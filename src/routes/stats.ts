import { Router } from "express";
import { usersCollection, donationRequestsCollection, fundingsCollection } from "../db.js";
import { requireAuth, requireRole, AuthedRequest } from "../middleware/auth.js";

const router = Router();

const DAY_MS = 24 * 60 * 60 * 1000;

type ChartPoint = { label: string; count: number };

function countInRange(timestamps: number[], start: number, end: number) {
  return timestamps.filter((time) => time >= start && time < end).length;
}

function buildDaily(timestamps: number[], now: Date): ChartPoint[] {
  const out: ChartPoint[] = [];
  for (let i = 6; i >= 0; i--) {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    const end = new Date(start.getTime() + DAY_MS);
    out.push({
      label: start.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" }),
      count: countInRange(timestamps, start.getTime(), end.getTime()),
    });
  }
  return out;
}

function buildWeekly(timestamps: number[], now: Date): ChartPoint[] {
  const out: ChartPoint[] = [];
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  for (let i = 7; i >= 0; i--) {
    const start = new Date(todayUtc - (i * 7 + 6) * DAY_MS);
    const end = new Date(start.getTime() + 7 * DAY_MS);
    out.push({
      label: start.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" }),
      count: countInRange(timestamps, start.getTime(), end.getTime()),
    });
  }
  return out;
}

function buildMonthly(timestamps: number[], now: Date): ChartPoint[] {
  const out: ChartPoint[] = [];
  for (let i = 5; i >= 0; i--) {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i + 1, 1));
    out.push({
      label: start.toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }),
      count: countInRange(timestamps, start.getTime(), end.getTime()),
    });
  }
  return out;
}

router.get("/", requireAuth, requireRole("admin", "volunteer"), async (_req: AuthedRequest, res) => {
  const [totalDonors, totalRequests, fundings, requests] = await Promise.all([
    usersCollection().countDocuments({ role: { $in: ["donor", "volunteer"] } }),
    donationRequestsCollection().countDocuments({}),
    fundingsCollection().find({ status: "success" }, { projection: { amount: 1 } }).toArray(),
    donationRequestsCollection().find({}, { projection: { createdAt: 1 } }).toArray(),
  ]);

  const totalFunding = fundings.reduce((sum, f) => sum + (Number(f.amount) || 0), 0);
  const timestamps = requests
    .map((r) => new Date(r.createdAt).getTime())
    .filter((time) => Number.isFinite(time));
  const now = new Date();

  res.json({
    success: true,
    data: {
      totalDonors,
      totalFunding: Math.round(totalFunding * 100) / 100,
      totalRequests,
      chart: {
        daily: buildDaily(timestamps, now),
        weekly: buildWeekly(timestamps, now),
        monthly: buildMonthly(timestamps, now),
      },
    },
  });
});

export default router;
