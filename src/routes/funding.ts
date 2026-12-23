import { Router, type Request } from "express";
import { ObjectId } from "mongodb";
import { fundingsCollection } from "../db.js";
import { requireAuth, AuthedRequest } from "../middleware/auth.js";
import { env } from "../env.js";
import { initiateSslcommerz, validateSslcommerz } from "../utils/sslcommerz.js";

const router = Router();

type FundingStatus = "pending" | "success" | "failed" | "canceled";

interface FundingDoc {
  _id: ObjectId;
  userId: string;
  userName: string;
  userEmail: string;
  amount: number;
  currency: string;
  tranId: string;
  status: FundingStatus;
  paymentMethod?: string;
  valId?: string;
  gatewayStatus?: string;
  createdAt: Date;
  updatedAt?: Date;
}

const serialize = (doc: FundingDoc) => {
  const { _id, ...rest } = doc;
  return { ...rest, id: _id?.toString() };
};

function pickBody(req: Request) {
  const source = { ...(req.query || {}), ...(req.body || {}) };
  return {
    tranId: String(source.tran_id || source.tranId || "").trim(),
    valId: String(source.val_id || source.valId || "").trim(),
    gatewayStatus: String(source.status || source.gatewayStatus || "").trim().toUpperCase(),
  };
}

async function settleFunding(tranId: string, valId: string, gatewayStatus: string) {
  const funding = (await fundingsCollection().findOne({ tranId })) as unknown as FundingDoc | null;
  if (!funding) return null;
  if (funding.status === "success") return funding;

  let nextStatus: FundingStatus | null = null;
  let paymentMethod = funding.paymentMethod || "";
  let normalizedGatewayStatus = gatewayStatus;

  if (valId) {
    const validation = await validateSslcommerz(valId);
    const validatedStatus = String(validation?.status || "").toUpperCase();
    normalizedGatewayStatus = validatedStatus || gatewayStatus;
    const isValid = validatedStatus === "VALID" || validatedStatus === "VALIDATED";
    const sameTran = String(validation?.tran_id || "") === tranId;
    const sameAmount =
      Number.isFinite(Number(validation?.amount)) &&
      Math.abs(Number(validation.amount) - Number(funding.amount)) < 0.01;
    const sameCurrency =
      !validation?.currency ||
      String(validation.currency).toUpperCase() === String(funding.currency || "BDT").toUpperCase();

    if (isValid && sameTran && sameAmount && sameCurrency) {
      nextStatus = "success";
      paymentMethod = String(validation?.card_type || validation?.card_brand || validation?.bank_tran_id || paymentMethod || "");
    } else if (sameTran && (validatedStatus === "CANCELLED" || gatewayStatus === "CANCELLED")) {
      nextStatus = "canceled";
    } else if (
      sameTran &&
      ["FAILED", "UNATTEMPTED", "INVALID", "INVALID_TRANSACTION"].includes(validatedStatus)
    ) {
      nextStatus = "failed";
    } else {
      console.warn("Ignoring unverified payment validation", { tranId, validatedStatus, sameTran, sameAmount, sameCurrency });
    }
  } else if (["CANCELLED", "CANCEL"].includes(gatewayStatus)) {
    nextStatus = "canceled";
  } else if (["FAILED", "UNATTEMPTED", "INVALID", "FAIL"].includes(gatewayStatus)) {
    nextStatus = "failed";
  }

  if (!nextStatus) return funding;

  await fundingsCollection().updateOne(
    { _id: funding._id, status: { $ne: "success" } },
    {
      $set: {
        status: nextStatus,
        ...(valId ? { valId } : {}),
        ...(normalizedGatewayStatus ? { gatewayStatus: normalizedGatewayStatus } : {}),
        ...(paymentMethod ? { paymentMethod } : {}),
        updatedAt: new Date(),
      },
    }
  );

  return (await fundingsCollection().findOne({ _id: funding._id })) as unknown as FundingDoc | null;
}

router.get("/", requireAuth, async (_req: AuthedRequest, res) => {
  const fundings = (await fundingsCollection().find({ status: "success" }).sort({ createdAt: -1 }).limit(200).toArray()) as unknown as FundingDoc[];
  const total = fundings.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  res.json({ success: true, data: fundings.map(serialize), total: Math.round(total * 100) / 100 });
});

router.post("/initiate", requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const rawAmount = Number(req.body?.amount);
  if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 1_000_000) {
    res.status(400).json({ success: false, message: "Enter a valid funding amount" });
    return;
  }

  const amount = Math.round(rawAmount * 100) / 100;
  const tranId = `FUND_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date();

  const pending: Omit<FundingDoc, "_id"> = {
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    amount,
    currency: "BDT",
    tranId,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };
  const inserted = await fundingsCollection().insertOne(pending as never);
  const insertedId = inserted.insertedId as ObjectId;

  try {
    const result = await initiateSslcommerz({
      total_amount: amount.toFixed(2),
      currency: "BDT",
      tran_id: tranId,
      success_url: `${env.serverBaseUrl}/api/funding/callback/success`,
      fail_url: `${env.serverBaseUrl}/api/funding/callback/fail`,
      cancel_url: `${env.serverBaseUrl}/api/funding/callback/cancel`,
      ipn_url: `${env.serverBaseUrl}/api/funding/ipn`,
      cus_name: user.name,
      cus_email: user.email,
      cus_add1: user.district || "Dhaka",
      cus_city: user.district || "Dhaka",
      cus_country: "Bangladesh",
      cus_postcode: "1000",
      cus_phone: "01700000000",
      shipping_method: "NO",
      product_name: "LifeDrop Blood Donation Fund",
      product_category: "Donation",
      product_profile: "general",
    });

    if (result?.status !== "SUCCESS" || !result?.GatewayPageURL) {
      await fundingsCollection().updateOne(
        { _id: insertedId },
        { $set: { status: "failed", gatewayStatus: String(result?.status || "FAILED"), updatedAt: new Date() } }
      );
      res.status(502).json({
        success: false,
        message: "Payment gateway is unavailable. Please try again.",
        reason: result?.failedreason,
      });
      return;
    }

    res.json({ success: true, data: { gatewayUrl: result.GatewayPageURL, tranId } });
  } catch (error) {
    console.error("SSLCommerz initiation failed:", error);
    await fundingsCollection().updateOne(
      { _id: insertedId },
      { $set: { status: "failed", gatewayStatus: "ERROR", updatedAt: new Date() } }
    );
    res.status(502).json({ success: false, message: "Could not reach the payment gateway. Please try again." });
  }
});

// Browser redirect target from SSLCommerz (received as POST/GET form data).
router.all("/callback/:result", async (req, res) => {
  const result = String(req.params.result);
  const { tranId, valId, gatewayStatus } = pickBody(req);
  const outcome = ["success", "fail", "cancel"].includes(result) ? result : "fail";

  if (tranId) {
    try {
      await settleFunding(tranId, valId, gatewayStatus || (outcome === "cancel" ? "CANCELLED" : outcome === "fail" ? "FAILED" : ""));
    } catch (error) {
      console.error("Payment callback settlement failed:", error);
    }
  }

  const params = new URLSearchParams();
  if (tranId) params.set("tran_id", tranId);
  if (valId) params.set("val_id", valId);
  if (gatewayStatus) params.set("status", gatewayStatus);
  const query = params.toString() ? `?${params.toString()}` : "";
  res.redirect(302, `${env.clientUrl}/funding/${outcome}${query}`);
});

router.post("/ipn", async (req, res) => {
  const { tranId, valId, gatewayStatus } = pickBody(req);
  if (!tranId) {
    res.status(400).json({ success: false, message: "tran_id is required" });
    return;
  }
  try {
    const funding = await settleFunding(tranId, valId, gatewayStatus);
    if (!funding) {
      res.status(404).json({ success: false, message: "Funding record not found" });
      return;
    }
    res.json({ success: true });
  } catch (error) {
    console.error("SSLCommerz IPN validation failed:", error);
    res.status(500).json({ success: false, message: "IPN validation failed" });
  }
});

router.post("/validate", requireAuth, async (req: AuthedRequest, res) => {
  const { tranId, valId, gatewayStatus } = pickBody(req);
  if (!tranId) {
    res.status(400).json({ success: false, message: "tran_id is required" });
    return;
  }

  const existing = (await fundingsCollection().findOne({ tranId })) as unknown as FundingDoc | null;
  if (!existing) {
    res.status(404).json({ success: false, message: "Funding record not found" });
    return;
  }
  if (existing.userId !== req.user!.id && req.user!.role !== "admin") {
    res.status(403).json({ success: false, message: "Forbidden" });
    return;
  }

  try {
    const funding = await settleFunding(tranId, valId, gatewayStatus);
    res.json({ success: true, data: funding ? serialize(funding) : serialize(existing) });
  } catch (error) {
    console.error("Funding validation failed:", error);
    res.status(502).json({ success: false, message: "Could not confirm the payment with SSLCommerz." });
  }
});

router.get("/verify", requireAuth, async (req: AuthedRequest, res) => {
  const tranId = String(req.query.tran_id || "").trim();
  if (!tranId) {
    res.status(400).json({ success: false, message: "tran_id is required" });
    return;
  }
  const funding = (await fundingsCollection().findOne({ tranId })) as unknown as FundingDoc | null;
  if (!funding) {
    res.status(404).json({ success: false, message: "Funding record not found" });
    return;
  }
  if (funding.userId !== req.user!.id && req.user!.role !== "admin") {
    res.status(403).json({ success: false, message: "Forbidden" });
    return;
  }
  res.json({ success: true, data: serialize(funding) });
});

export default router;
