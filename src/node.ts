import "dotenv/config";
import { app } from "./app.js";
import { env } from "./env.js";

const server = app.listen(env.port, () => {
  console.log(`LifeDrop Blood Donation API running on port ${env.port}`);
});

process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
});
