import express from "express";
import cors from "cors";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./auth.js";
import { env } from "./env.js";
import donationRequestsRouter from "./routes/donationRequests.js";
import usersRouter from "./routes/users.js";
import donorsRouter from "./routes/donors.js";
import fundingRouter from "./routes/funding.js";
import chatbotRouter from "./routes/chatbot.js";
import statsRouter from "./routes/stats.js";

const app = express();

app.use(cors({ origin: env.corsOrigin, credentials: true, allowedHeaders: ["Content-Type", "Authorization"], exposedHeaders: ["set-auth-token"] }));

// Better Auth handler is mounted before the JSON body parser so it can read the raw stream.
app.all("/api/auth/*splat", toNodeHandler(auth));

app.use(express.json({ limit: "5mb" }));

app.get("/", (_req, res) => res.json({ success: true, message: "Blood Donation API is running" }));
app.get("/api/health", (_req, res) => res.json({ success: true, status: "ok", time: new Date().toISOString() }));

app.use("/api/donation-requests", donationRequestsRouter);
app.use("/api/users", usersRouter);
app.use("/api/donors", donorsRouter);
app.use("/api/funding", fundingRouter);
app.use("/api/chatbot", chatbotRouter);
app.use("/api/stats", statsRouter);

app.use((_req, res) => {
  res.status(404).json({ success: false, message: "Not found" });
});

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ success: false, message: "Internal server error" });
});

app.listen(env.port, () => {
  console.log(`Blood Donation API running on port ${env.port}`);
});
