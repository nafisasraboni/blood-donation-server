import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { bearer, jwt } from "better-auth/plugins";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { db, usersCollection } from "./db.js";
import { env } from "./env.js";

type PlatformUser = {
  role?: string;
  status?: string;
  avatar?: string;
  image?: string | null;
  bloodGroup?: string;
  district?: string;
  upazila?: string;
};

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
  plugins: [
    bearer(),
    jwt({
      jwt: {
        expirationTime: "7d",
        definePayload: ({ user }) => {
          const platformUser = user as typeof user & PlatformUser;
          return {
            role: platformUser.role ?? "donor",
            status: platformUser.status ?? "active",
            name: user.name,
            email: user.email,
            avatar: platformUser.avatar || platformUser.image || "",
            bloodGroup: platformUser.bloodGroup ?? "",
            district: platformUser.district ?? "",
            upazila: platformUser.upazila ?? "",
          };
        },
      },
    }),
  ],
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;
      const email = String((ctx.body as { email?: unknown } | undefined)?.email ?? "")
        .trim()
        .toLowerCase();
      if (!email) return;

      const existing = await usersCollection().findOne({ email });
      if (existing?.status === "blocked") {
        throw new APIError("FORBIDDEN", {
          code: "ACCOUNT_BLOCKED",
          message: "Your account has been blocked. Please contact an administrator.",
        });
      }
    }),
  },
  trustedOrigins: Array.from(new Set([env.clientUrl, ...env.corsOrigin].filter(Boolean))),
});
