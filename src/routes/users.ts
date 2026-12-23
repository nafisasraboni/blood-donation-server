import { Router } from "express";
import { ObjectId } from "mongodb";
import { sessionsCollection, usersCollection } from "../db.js";
import { requireAuth, requireRole, AuthedRequest } from "../middleware/auth.js";
import { BLOOD_GROUPS, USER_ROLES, USER_STATUSES } from "../constants.js";
import { parseObjectId } from "../utils/objectId.js";

const router = Router();

interface UserDoc {
  _id: ObjectId;
  name?: string;
  email?: string;
  avatar?: string;
  image?: string | null;
  bloodGroup?: string;
  district?: string;
  upazila?: string;
  role?: string;
  status?: string;
  createdAt?: Date;
}

function serializeUser(u: UserDoc) {
  return {
    id: u._id?.toString(),
    name: u.name || "",
    email: u.email || "",
    avatar: u.avatar || u.image || "",
    bloodGroup: u.bloodGroup || "",
    district: u.district || "",
    upazila: u.upazila || "",
    role: u.role || "donor",
    status: u.status || "active",
    createdAt: u.createdAt,
  };
}

router.get("/", requireAuth, requireRole("admin"), async (req: AuthedRequest, res) => {
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
  const filter: Record<string, unknown> = {};
  if (status === "active" || status === "blocked") filter.status = status;

  const [items, total] = await Promise.all([
    usersCollection()
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
    usersCollection().countDocuments(filter),
  ]);

  res.json({ success: true, data: items.map((item) => serializeUser(item as unknown as UserDoc)), total, page, limit });
});

router.get("/me", requireAuth, (req: AuthedRequest, res) => {
  res.json({ success: true, data: req.user });
});

router.patch("/me", requireAuth, async (req: AuthedRequest, res) => {
  const objectId = parseObjectId(req.user?.id);
  if (!objectId) {
    res.status(401).json({ success: false, message: "Unauthorized" });
    return;
  }

  const body = req.body || {};
  const set: Record<string, unknown> = {};

  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (!name || name.length > 100) {
      res.status(400).json({ success: false, message: "Name is required and must be under 100 characters" });
      return;
    }
    set.name = name;
  }

  if (body.avatar !== undefined) {
    const avatar = String(body.avatar).trim();
    if (avatar.length > 1000) {
      res.status(400).json({ success: false, message: "Avatar URL is too long" });
      return;
    }
    set.avatar = avatar;
    set.image = avatar;
  }

  if (body.bloodGroup !== undefined) {
    const bloodGroup = String(body.bloodGroup).trim();
    if (!BLOOD_GROUPS.includes(bloodGroup)) {
      res.status(400).json({ success: false, message: "Invalid blood group" });
      return;
    }
    set.bloodGroup = bloodGroup;
  }

  for (const field of ["district", "upazila"] as const) {
    if (body[field] !== undefined) {
      const value = String(body[field]).trim();
      if (!value || value.length > 100) {
        res.status(400).json({ success: false, message: `Invalid ${field}` });
        return;
      }
      set[field] = value;
    }
  }

  if (!Object.keys(set).length) {
    res.status(400).json({ success: false, message: "Nothing to update" });
    return;
  }

  set.updatedAt = new Date();
  const result = await usersCollection().updateOne({ _id: objectId }, { $set: set });
  if (!result.matchedCount) {
    res.status(404).json({ success: false, message: "User not found" });
    return;
  }

  const updated = await usersCollection().findOne({ _id: objectId });
  res.json({ success: true, message: "Profile updated", data: serializeUser(updated as unknown as UserDoc) });
});

router.patch("/:id", requireAuth, requireRole("admin"), async (req: AuthedRequest, res) => {
  const objectId = parseObjectId(req.params.id);
  if (!objectId) {
    res.status(400).json({ success: false, message: "Invalid user id" });
    return;
  }

  const { role, status } = req.body || {};
  const set: Record<string, unknown> = {};
  if (role !== undefined) {
    if (!USER_ROLES.includes(role)) {
      res.status(400).json({ success: false, message: "Invalid role" });
      return;
    }
    set.role = role;
  }
  if (status !== undefined) {
    if (!USER_STATUSES.includes(status)) {
      res.status(400).json({ success: false, message: "Invalid status" });
      return;
    }
    set.status = status;
  }
  if (!Object.keys(set).length) {
    res.status(400).json({ success: false, message: "Nothing to update" });
    return;
  }

  if (req.user?.id === objectId.toString()) {
    if (status === "blocked" || (role !== undefined && role !== "admin")) {
      res.status(400).json({ success: false, message: "You cannot block or demote your own admin account" });
      return;
    }
  }

  set.updatedAt = new Date();
  const result = await usersCollection().updateOne({ _id: objectId }, { $set: set });
  if (!result.matchedCount) {
    res.status(404).json({ success: false, message: "User not found" });
    return;
  }

  if (status === "blocked") {
    await sessionsCollection().deleteMany({
      $or: [{ userId: objectId }, { userId: objectId.toString() }],
    });
  }

  const updated = await usersCollection().findOne({ _id: objectId });
  res.json({ success: true, message: "User updated", data: serializeUser(updated as unknown as UserDoc) });
});

export default router;
