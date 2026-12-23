import { Router } from "express";
import { usersCollection } from "../db.js";
import { BLOOD_GROUPS } from "../constants.js";

const router = Router();

router.get("/", async (req, res) => {
  const bloodGroup = String(req.query.bloodGroup || "").trim();
  const district = String(req.query.district || "").trim();
  const upazila = String(req.query.upazila || "").trim();

  if (!bloodGroup || !district || !upazila) {
    res.status(400).json({ success: false, message: "bloodGroup, district and upazila are required" });
    return;
  }
  if (!BLOOD_GROUPS.includes(bloodGroup)) {
    res.status(400).json({ success: false, message: "Invalid blood group" });
    return;
  }

  const filter = {
    role: { $in: ["donor", "volunteer"] },
    status: "active",
    bloodGroup,
    district,
    upazila,
  };

  const users = await usersCollection()
    .find(filter, { projection: { name: 1, email: 1, avatar: 1, image: 1, bloodGroup: 1, district: 1, upazila: 1 } })
    .sort({ name: 1 })
    .limit(200)
    .toArray();

  res.json({
    success: true,
    data: users.map((u: any) => ({
      id: u._id?.toString(),
      name: u.name,
      email: u.email,
      avatar: u.avatar || u.image || "",
      bloodGroup: u.bloodGroup,
      district: u.district,
      upazila: u.upazila,
    })),
  });
});

export default router;
