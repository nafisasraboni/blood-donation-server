import { Router } from "express";
import { ObjectId } from "mongodb";
import { donationRequestsCollection } from "../db.js";
import { requireAuth, requireRole, AuthedRequest } from "../middleware/auth.js";
import { BLOOD_GROUPS, REQUEST_STATUSES } from "../constants.js";

const router = Router();

interface DonationRequestDoc {
  _id: ObjectId;
  requesterId: string;
  requesterName: string;
  requesterEmail: string;
  recipientName: string;
  recipientDistrict: string;
  recipientUpazila: string;
  hospitalName: string;
  fullAddress: string;
  bloodGroup: string;
  donationDate: string;
  donationTime: string;
  requestMessage: string;
  status: string;
  donorId?: string;
  donorName?: string;
  donorEmail?: string;
  createdAt: Date;
  updatedAt: Date;
}

const text = (value: unknown, max = 2000) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const isValidDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime());

const isValidTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value);

const findById = async (id: string) => {
  try {
    return (await donationRequestsCollection().findOne({ _id: new ObjectId(id) })) as unknown as DonationRequestDoc | null;
  } catch {
    return null;
  }
};

const serialize = (doc: DonationRequestDoc) => {
  const { _id, ...rest } = doc;
  return { ...rest, id: _id?.toString() };
};

const serializePublic = (doc: Partial<DonationRequestDoc>) => ({
  id: doc._id?.toString(),
  recipientName: doc.recipientName,
  recipientDistrict: doc.recipientDistrict,
  recipientUpazila: doc.recipientUpazila,
  bloodGroup: doc.bloodGroup,
  donationDate: doc.donationDate,
  donationTime: doc.donationTime,
});

// Public: only pending requests, with private contact details removed.
router.get("/public", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 9));
  const filter = { status: "pending" };
  const projection = {
    recipientName: 1,
    recipientDistrict: 1,
    recipientUpazila: 1,
    bloodGroup: 1,
    donationDate: 1,
    donationTime: 1,
  };

  const [items, total] = await Promise.all([
    donationRequestsCollection()
      .find(filter, { projection })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
    donationRequestsCollection().countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: items.map((item) => serializePublic(item as Partial<DonationRequestDoc>)),
    total,
    page,
    limit,
  });
});

// Authenticated: own requests, or all requests for admin/volunteer.
router.get("/", requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const scope = req.query.scope === "all" ? "all" : "own";
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));

  if (scope === "all" && !["admin", "volunteer"].includes(user.role)) {
    res.status(403).json({ success: false, message: "Forbidden" });
    return;
  }
  if (status && !REQUEST_STATUSES.includes(status)) {
    res.status(400).json({ success: false, message: "Invalid status filter" });
    return;
  }

  const filter: Record<string, unknown> = scope === "own" ? { requesterId: user.id } : {};
  if (status) filter.status = status;

  const [items, total] = await Promise.all([
    donationRequestsCollection().find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
    donationRequestsCollection().countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: items.map((item) => serialize(item as unknown as DonationRequestDoc)),
    total,
    page,
    limit,
  });
});

router.post("/", requireAuth, requireRole("donor", "volunteer", "admin"), async (req: AuthedRequest, res) => {
  const user = req.user!;
  const body = req.body || {};

  const data = {
    recipientName: text(body.recipientName, 120),
    recipientDistrict: text(body.recipientDistrict, 80),
    recipientUpazila: text(body.recipientUpazila, 80),
    hospitalName: text(body.hospitalName, 160),
    fullAddress: text(body.fullAddress, 300),
    bloodGroup: text(body.bloodGroup, 8),
    donationDate: text(body.donationDate, 10),
    donationTime: text(body.donationTime, 8),
    requestMessage: text(body.requestMessage, 2000),
  };

  const missing = Object.entries(data).filter(([, value]) => !value).map(([key]) => key);
  if (missing.length) {
    res.status(400).json({ success: false, message: `Missing fields: ${missing.join(", ")}` });
    return;
  }
  if (!BLOOD_GROUPS.includes(data.bloodGroup)) {
    res.status(400).json({ success: false, message: "Invalid blood group" });
    return;
  }
  if (!isValidDate(data.donationDate)) {
    res.status(400).json({ success: false, message: "Invalid donation date" });
    return;
  }
  if (!isValidTime(data.donationTime)) {
    res.status(400).json({ success: false, message: "Invalid donation time" });
    return;
  }

  const now = new Date();
  const doc: Omit<DonationRequestDoc, "_id"> = {
    requesterId: user.id,
    requesterName: user.name,
    requesterEmail: user.email,
    ...data,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };
  const result = await donationRequestsCollection().insertOne(doc as never);
  res.status(201).json({
    success: true,
    data: serialize({ ...doc, _id: result.insertedId } as DonationRequestDoc),
  });
});

router.get("/:id", requireAuth, async (req: AuthedRequest, res) => {
  const doc = await findById(String(req.params.id));
  if (!doc) {
    res.status(404).json({ success: false, message: "Donation request not found" });
    return;
  }
  res.json({ success: true, data: serialize(doc) });
});

router.post("/:id/donate", requireAuth, requireRole("donor", "admin"), async (req: AuthedRequest, res) => {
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

  const now = new Date();
  const result = await donationRequestsCollection().updateOne(
    { _id: doc._id, status: "pending" },
    {
      $set: {
        status: "inprogress",
        donorId: user.id,
        donorName: user.name,
        donorEmail: user.email,
        updatedAt: now,
      },
    }
  );
  if (!result.modifiedCount) {
    res.status(409).json({ success: false, message: "This request was just accepted by another donor" });
    return;
  }

  const updated = await findById(String(req.params.id));
  res.json({ success: true, message: "You have accepted this donation request", data: updated ? serialize(updated) : undefined });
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
  const isDonorOwner = user.role === "donor" && isOwner;
  const body = req.body || {};

  if (body.status !== undefined) {
    const newStatus = String(body.status);
    if (!REQUEST_STATUSES.includes(newStatus)) {
      res.status(400).json({ success: false, message: "Invalid status" });
      return;
    }

    if (isAdmin || isVolunteer) {
      // Admin and volunteer can update the status only.
    } else if (isDonorOwner) {
      const allowed = doc.status === "inprogress" && (newStatus === "done" || newStatus === "canceled");
      if (!allowed) {
        res.status(400).json({ success: false, message: "You can only mark an in-progress request as done or canceled" });
        return;
      }
    } else {
      res.status(403).json({ success: false, message: "Forbidden" });
      return;
    }

    if (newStatus === "pending") {
      await donationRequestsCollection().updateOne(
        { _id: doc._id },
        { $set: { status: newStatus, updatedAt: new Date() }, $unset: { donorId: "", donorName: "", donorEmail: "" } }
      );
    } else {
      await donationRequestsCollection().updateOne(
        { _id: doc._id },
        { $set: { status: newStatus, updatedAt: new Date() } }
      );
    }

    const updated = await findById(String(req.params.id));
    res.json({ success: true, message: "Status updated", data: updated ? serialize(updated) : undefined });
    return;
  }

  if (!(isAdmin || isDonorOwner)) {
    res.status(403).json({ success: false, message: "Forbidden" });
    return;
  }

  const allowedFields = [
    "recipientName",
    "recipientDistrict",
    "recipientUpazila",
    "hospitalName",
    "fullAddress",
    "bloodGroup",
    "donationDate",
    "donationTime",
    "requestMessage",
  ] as const;
  const limits: Record<(typeof allowedFields)[number], number> = {
    recipientName: 120,
    recipientDistrict: 80,
    recipientUpazila: 80,
    hospitalName: 160,
    fullAddress: 300,
    bloodGroup: 8,
    donationDate: 10,
    donationTime: 8,
    requestMessage: 2000,
  };

  const set: Record<string, unknown> = {};
  for (const field of allowedFields) {
    if (body[field] !== undefined) {
      const value = text(body[field], limits[field]);
      if (!value) {
        res.status(400).json({ success: false, message: `${field} cannot be empty` });
        return;
      }
      set[field] = value;
    }
  }

  if (set.bloodGroup !== undefined && !BLOOD_GROUPS.includes(String(set.bloodGroup))) {
    res.status(400).json({ success: false, message: "Invalid blood group" });
    return;
  }
  if (set.donationDate !== undefined && !isValidDate(String(set.donationDate))) {
    res.status(400).json({ success: false, message: "Invalid donation date" });
    return;
  }
  if (set.donationTime !== undefined && !isValidTime(String(set.donationTime))) {
    res.status(400).json({ success: false, message: "Invalid donation time" });
    return;
  }
  if (!Object.keys(set).length) {
    res.status(400).json({ success: false, message: "Nothing to update" });
    return;
  }

  set.updatedAt = new Date();
  await donationRequestsCollection().updateOne({ _id: doc._id }, { $set: set });
  const updated = await findById(String(req.params.id));
  res.json({ success: true, message: "Donation request updated", data: updated ? serialize(updated) : undefined });
});

router.delete("/:id", requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const doc = await findById(String(req.params.id));
  if (!doc) {
    res.status(404).json({ success: false, message: "Donation request not found" });
    return;
  }
  const canDelete = user.role === "admin" || (user.role === "donor" && doc.requesterId === user.id);
  if (!canDelete) {
    res.status(403).json({ success: false, message: "Forbidden" });
    return;
  }
  await donationRequestsCollection().deleteOne({ _id: doc._id });
  res.json({ success: true, message: "Donation request deleted" });
});

export default router;
