import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { bearer } from "better-auth/plugins";
import { db } from "./db.js";
import { env } from "./env.js";

export const auth = betterAuth({
  database: mongodbAdapter(db),
  baseURL: env.serverBaseUrl,
  secret: env.betterAuthSecret,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
  },
  user: {
    additionalFields: {
      avatar: { type: "string", input: true, required: false },
      bloodGroup: { type: "string", input: true, required: true },
      district: { type: "string", input: true, required: true },
      upazila: { type: "string", input: true, required: true },
      role: { type: "string", input: false, defaultValue: "donor" },
      status: { type: "string", input: false, defaultValue: "active" },
    },
  },
  plugins: [bearer()],
  trustedOrigins: [env.clientUrl, ...env.corsOrigin],
});
