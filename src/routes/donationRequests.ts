import { Router } from "express";
import { ObjectId } from "mongodb";
import { donationRequestsCollection } from "../db.js";
import { requireAuth, requireRole, AuthedRequest } from "../middleware/auth.js";
import { BLOOD_GROUPS, REQUEST_STATUSES } from "../constants.js";

const router = Router();

const findById = async (id: string) => {
  try {
    return await donationRequestsCollection().findOne({ _id: new ObjectId(id) });
  } catch {
    return null;
  }
};

const serialize = (doc: any) => ({
  ...doc,
  id: doc?._id?.toString(),
  _id: undefined,
});

// Public: only pending requests for the home / public listing page
router.get("/public", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Number(req.query.limit) || 12);
  const filter: any = { status: "pending" };
  const [items, total] = await Promise.all([
    donationRequestsCollection().find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
    donationRequestsCollection().countDocuments(filter),
  ]);
  res.json({ success: true, data: items.map(serialize), total, page, limit });
});

// Authenticated listing: own (default) or all (admin/volunteer)
router.get("/", requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const scope = req.query.scope === "all" ? "all" : "own";
  const status = req.query.status as string | undefined;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Number(req.query.limit) || 10);

  if (scope === "all" && !["admin", "volunteer"].includes(user.role)) {
    res.status(403).json({ success: false, message: "Forbidden" });
    return;
  }

  const filter: any = scope === "own" ? { requesterId: user.id } : {};
  if (status && REQUEST_STATUSES.includes(status)) filter.status = status;

  const [items, total] = await Promise.all([
    donationRequestsCollection().find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
    donationRequestsCollection().countDocuments(filter),
  ]);
  res.json({ success: true, data: items.map(serialize), total, page, limit });
});

router.post("/", requireAuth, requireRole("donor", "volunteer", "admin"), async (req: AuthedRequest, res) => {
  const user = req.user!;
  const {
    recipientName,
    recipientDistrict,
    recipientUpazila,
    hospitalName,
    fullAddress,
    bloodGroup,
    donationDate,
    donationTime,
    requestMessage,
  } = req.body || {};

  const requiredFields: Record<string, unknown> = {
    recipientName,
    recipientDistrict,
    recipientUpazila,
    hospitalName,
    fullAddress,
    bloodGroup,
    donationDate,
    donationTime,
    requestMessage,
  };
  const missing = Object.entries(requiredFields).filter(([, v]) => !v || String(v).trim() === "").map(([k]) => k);
  if (missing.length) {
    res.status(400).json({ success: false, message: `Missing fields: ${missing.join(", ")}` });
    return;
  }
  if (!BLOOD_GROUPS.includes(bloodGroup)) {
    res.status(400).json({ success: false, message: "Invalid blood group" });
    return;
  }

  const now = new Date();
  const doc = {
    requesterId: user.id,
    requesterName: user.name,
    requesterEmail: user.email,
    recipientName,
    recipientDistrict,
    recipientUpazila,
    hospitalName,
    fullAddress,
    bloodGroup,
    donationDate,
    donationTime,
    requestMessage,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };
  const result = await donationRequestsCollection().insertOne(doc as any);
  res.status(201).json({ success: true, data: serialize({ ...doc, _id: result.insertedId }) });
});

router.get("/:id", requireAuth, async (req: AuthedRequest, res) => {
  const doc = await findById(String(req.params.id));
  if (!doc) {
    res.status(404).json({ success: false, message: "Donation request not found" });
    return;
  }
  res.json({ success: true, data: serialize(doc) });
});

router.post("/:id/donate", requireAuth, requireRole("donor", "volunteer", "admin"), async (req: AuthedRequest, res) => {
  const user = req.user!;
  const doc = await findById(String(req.params.id));
  if (!doc) {
    res.status(404).json({ success: false, message: "Donation request not found" });
    return;
  }
  if (doc.status !== "pending") {
    res.status(400).json({ success: false, message: "This request is no longer pending" });
    return;
  }
  await donationRequestsCollection().updateOne(
    { _id: doc._id },
    {
      $set: {
        status: "inprogress",
        donorId: user.id,
        donorName: user.name,
        donorEmail: user.email,
        updatedAt: new Date(),
      },
    }
  );
  res.json({ success: true, message: "You have accepted this donation request" });
});

router.patch("/:id", requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const doc = await findById(String(req.params.id));
  if (!doc) {
    res.status(404).json({ success: false, message: "Donation request not found" });
    return;
  }
  const isOwner = doc.requesterId === user.id;
  const isAdmin = user.role === "admin";
  const isVolunteer = user.role === "volunteer";

  if (req.body?.status) {
    const newStatus = req.body.status as string;
    if (!REQUEST_STATUSES.includes(newStatus)) {
      res.status(400).json({ success: false, message: "Invalid status" });
      return;
    }
    if (!(isOwner || isAdmin || isVolunteer)) {
      res.status(403).json({ success: false, message: "Forbidden" });
      return;
    }
    if (doc.status === "done" || doc.status === "canceled") {
      res.status(400).json({ success: false, message: "This request is already finalized" });
      return;
    }
    if (isOwner && !isAdmin && !isVolunteer) {
      const allowed = doc.status === "inprogress" && (newStatus === "done" || newStatus === "canceled");
      if (!allowed) {
        res.status(400).json({ success: false, message: "You can only mark an in-progress request as done or canceled" });
        return;
      }
    }
    await donationRequestsCollection().updateOne({ _id: doc._id }, { $set: { status: newStatus, updatedAt: new Date() } });
    res.json({ success: true, message: "Status updated" });
    return;
  }

  if (!(isOwner || isAdmin)) {
    res.status(403).json({ success: false, message: "Forbidden" });
    return;
  }
  if (doc.status === "done" || doc.status === "canceled") {
    res.status(400).json({ success: false, message: "This request is already finalized" });
    return;
  }

  const allowed = ["recipientName", "recipientDistrict", "recipientUpazila", "hospitalName", "fullAddress", "bloodGroup", "donationDate", "donationTime", "requestMessage"];
  const set: Record<string, unknown> = {};
  for (const field of allowed) {
    if (req.body?.[field] !== undefined) set[field] = req.body[field];
  }
  if (set.bloodGroup && !BLOOD_GROUPS.includes(String(set.bloodGroup))) {
    res.status(400).json({ success: false, message: "Invalid blood group" });
    return;
  }
  set.updatedAt = new Date();
  await donationRequestsCollection().updateOne({ _id: doc._id }, { $set: set });
  res.json({ success: true, message: "Donation request updated" });
});

router.delete("/:id", requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const doc = await findById(String(req.params.id));
  if (!doc) {
    res.status(404).json({ success: false, message: "Donation request not found" });
    return;
  }
  if (!(doc.requesterId === user.id || user.role === "admin")) {
    res.status(403).json({ success: false, message: "Forbidden" });
    return;
  }
  await donationRequestsCollection().deleteOne({ _id: doc._id });
  res.json({ success: true, message: "Donation request deleted" });
});

export default router;
