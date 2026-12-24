import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { bearer, jwt } from "better-auth/plugins";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { getDb, hasRequestContext, usersCollection } from "./db.js";
import { env } from "./env.js";

// Better Auth resolves the database lazily on every call, so a proxy lets the
// same auth instance work with a per-request MongoDB connection in Workers
// while Node keeps using its shared client. Module-init index creation has no
// request context, so collections are silently skipped until a real request.
const mongodbDatabaseProxy = new Proxy({} as ReturnType<typeof getDb>, {
  get(_target, property) {
    const database = getDb();
    const value = (database as unknown as Record<PropertyKey, unknown>)[property];
    if (typeof value !== "function") return value;
    if (property === "collection") {
      return (...args: unknown[]) => {
        const collection = (value as (...a: unknown[]) => Record<PropertyKey, unknown>).apply(database, args);
        if (hasRequestContext()) return collection;
        return new Proxy(collection, {
          get(target, key) {
            const member = (target as Record<PropertyKey, unknown>)[key];
            if (["createIndex", "listIndexes"].includes(String(key))) {
              return async () => ({ acknowledged: true, createdCollectionAutomatically: false, numIndexesBefore: 0, numIndexesAfter: 0 });
            }
            return typeof member === "function" ? member.bind(target) : member;
          },
        });
      };
    }
    return value.bind(database);
  },
});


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
  database: mongodbAdapter(mongodbDatabaseProxy),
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
