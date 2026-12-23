import { Router } from "express";
import { usersCollection, donationRequestsCollection, fundingsCollection } from "../db.js";
import { requireAuth, requireRole, AuthedRequest } from "../middleware/auth.js";

const router = Router();

function bucketByDays(counts: Map<string, number>, days: number) {
  const out: { label: string; count: number }[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    out.push({ label: `${d.getDate()}/${d.getMonth() + 1}`, count: counts.get(key) || 0 });
  }
  return out;
}

router.get("/", requireAuth, requireRole("admin", "volunteer"), async (_req: AuthedRequest, res) => {
  const [totalDonors, totalRequests, fundings, requests] = await Promise.all([
    usersCollection().countDocuments({ role: "donor" }),
    donationRequestsCollection().countDocuments({}),
    fundingsCollection().find({ status: "success" }, { projection: { amount: 1 } }).toArray(),
    donationRequestsCollection().find({}, { projection: { createdAt: 1 } }).toArray(),
  ]);

  const totalFunding = fundings.reduce((sum, f) => sum + (Number(f.amount) || 0), 0);

  const daily = new Map<string, number>();
  for (const r of requests) {
    const key = new Date(r.createdAt).toISOString().slice(0, 10);
    daily.set(key, (daily.get(key) || 0) + 1);
  }

  res.json({
    success: true,
    data: {
      totalDonors,
      totalFunding,
      totalRequests,
      chart: {
        daily: bucketByDays(daily, 7),
      },
    },
  });
});

export default router;
