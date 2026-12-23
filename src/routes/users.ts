import { Router } from "express";
import { usersCollection } from "../db.js";
import { requireAuth, requireRole, AuthedRequest } from "../middleware/auth.js";
import { BLOOD_GROUPS, USER_ROLES, USER_STATUSES } from "../constants.js";

const router = Router();

const serialize = (u: any) => ({
  id: u._id?.toString(),
  name: u.name,
  email: u.email,
  avatar: u.avatar || u.image || "",
  bloodGroup: u.bloodGroup || "",
  district: u.district || "",
  upazila: u.upazila || "",
  role: u.role,
  status: u.status,
  createdAt: u.createdAt,
});

router.get("/", requireAuth, requireRole("admin"), async (req: AuthedRequest, res) => {
  const status = req.query.status as string | undefined;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Number(req.query.limit) || 10);
  const filter: any = {};
  if (status === "active" || status === "blocked") filter.status = status;

  const [items, total] = await Promise.all([
    usersCollection().find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
    usersCollection().countDocuments(filter),
  ]);
  res.json({ success: true, data: items.map(serialize), total, page, limit });
});

router.patch("/me", requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const allowed = ["name", "avatar", "bloodGroup", "district", "upazila"];
  const set: Record<string, unknown> = {};
  for (const field of allowed) {
    if (req.body?.[field] !== undefined) set[field] = req.body[field];
  }
  if (set.bloodGroup && !BLOOD_GROUPS.includes(String(set.bloodGroup))) {
    res.status(400).json({ success: false, message: "Invalid blood group" });
    return;
  }
  if (!Object.keys(set).length) {
    res.status(400).json({ success: false, message: "Nothing to update" });
    return;
  }
  await usersCollection().updateOne({ _id: user.id }, { $set: set });
  res.json({ success: true, message: "Profile updated" });
});

router.patch("/:id", requireAuth, requireRole("admin"), async (req: AuthedRequest, res) => {
  const { role, status } = req.body || {};
  const set: Record<string, unknown> = {};
  if (role && USER_ROLES.includes(role)) set.role = role;
  if (status && USER_STATUSES.includes(status)) set.status = status;
  if (!Object.keys(set).length) {
    res.status(400).json({ success: false, message: "Nothing to update" });
    return;
  }

  const result = await usersCollection().updateOne({ _id: String(req.params.id) }, { $set: set });
  if (!result.matchedCount) {
    res.status(404).json({ success: false, message: "User not found" });
    return;
  }
  res.json({ success: true, message: "User updated" });
});

export default router;
