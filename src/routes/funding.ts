import { Router } from "express";
import { ObjectId } from "mongodb";
import { fundingsCollection } from "../db.js";
import { requireAuth, AuthedRequest } from "../middleware/auth.js";
import { env } from "../env.js";
import { initiateSslcommerz, validateSslcommerz } from "../utils/sslcommerz.js";

const router = Router();

const serialize = (doc: any) => ({
  ...doc,
  id: doc?._id?.toString(),
  _id: undefined,
});

router.get("/", requireAuth, async (_req: AuthedRequest, res) => {
  const fundings = await fundingsCollection().find({}).sort({ createdAt: -1 }).limit(200).toArray();
  res.json({ success: true, data: fundings.map(serialize) });
});

router.post("/initiate", requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const amount = Number(req.body?.amount);
  if (!amount || amount <= 0) {
    res.status(400).json({ success: false, message: "A valid amount is required" });
    return;
  }
  const tranId = `FUND_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date();

  const response = await initiateSslcommerz({
    total_amount: amount.toFixed(2),
    currency: "BDT",
    tran_id: tranId,
    success_url: `${env.clientUrl}/funding/success`,
    fail_url: `${env.clientUrl}/funding/fail`,
    cancel_url: `${env.clientUrl}/funding/cancel`,
    ipn_url: `${env.serverBaseUrl}/api/funding/ipn`,
    cus_name: user.name,
    cus_email: user.email,
    cus_add1: user.district || "Dhaka",
    cus_city: user.district || "Dhaka",
    cus_country: "Bangladesh",
    cus_postcode: "1000",
    cus_phone: "01700000000",
    shipping_method: "NO",
    product_name: "Blood Donation Fund",
    product_category: "Donation",
    product_profile: "general",
  });

  if (response?.status !== "SUCCESS" || !response?.GatewayPageURL) {
    res.status(502).json({ success: false, message: "Payment gateway is unavailable. Please try again.", reason: response?.failedreason });
    return;
  }

  await fundingsCollection().insertOne({
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    amount,
    currency: "BDT",
    tranId,
    status: "pending",
    createdAt: now,
  } as any);

  res.json({ success: true, data: { gatewayUrl: response.GatewayPageURL, tranId } });
});

router.post("/ipn", async (req, res) => {
  const body = req.body || {};
  const valId = body.val_id || body.verify_sign;
  const tranId = body.tran_id;
  if (!valId) {
    res.status(400).json({ success: false });
    return;
  }
  const validation = await validateSslcommerz(valId);
  const ok = validation?.status === "VALID" || validation?.status === "VALIDATED";
  const status = ok ? "success" : body.status === "CANCELLED" ? "canceled" : "failed";
  await fundingsCollection().updateOne(
    { tranId },
    { $set: { status, paymentMethod: body.card_type || body.method || "", updatedAt: new Date() } }
  );
  res.json({ success: true });
});

router.get("/verify", requireAuth, async (req: AuthedRequest, res) => {
  const tranId = String(req.query.tran_id || "");
  const funding = await fundingsCollection().findOne({ tranId });
  if (!funding) {
    res.status(404).json({ success: false, message: "Funding record not found" });
    return;
  }
  if (funding.status === "success") {
    res.json({ success: true, data: serialize(funding) });
    return;
  }
  // Ask SSLCommerz by tran id via a dummy validation only when val_id exists; otherwise report current status.
  res.json({ success: true, data: serialize(funding) });
});

export default router;
