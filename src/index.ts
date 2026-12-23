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

app.set("trust proxy", 1);

const allowedOrigins = new Set([...env.corsOrigin, env.clientUrl].filter(Boolean));

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization"],
    exposedHeaders: ["set-auth-token", "set-auth-jwt"],
  })
);

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});

// Better Auth needs the raw request stream, so mount it before body parsers.
app.all("/api/auth/*splat", toNodeHandler(auth));

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

app.get("/", (_req, res) => res.json({ success: true, message: "LifeDrop Blood Donation API is running" }));
app.get("/api/health", (_req, res) =>
  res.json({ success: true, status: "ok", time: new Date().toISOString() })
);

app.use("/api/donation-requests", donationRequestsRouter);
app.use("/api/users", usersRouter);
app.use("/api/donors", donorsRouter);
app.use("/api/funding", fundingRouter);
app.use("/api/chatbot", chatbotRouter);
app.use("/api/stats", statsRouter);

app.use((_req, res) => {
  res.status(404).json({ success: false, message: "Not found" });
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("Unhandled API error:", err);
  if (res.headersSent) return;
  res.status(500).json({ success: false, message: "Internal server error" });
});

const server = app.listen(env.port, () => {
  console.log(`LifeDrop Blood Donation API running on port ${env.port}`);
});

process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
});
