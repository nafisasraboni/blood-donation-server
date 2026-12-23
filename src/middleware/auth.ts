import type { NextFunction, Request, Response } from "express";
import { ObjectId } from "mongodb";
import { auth } from "../auth.js";
import { usersCollection } from "../db.js";
import { parseObjectId } from "../utils/objectId.js";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  bloodGroup?: string;
  district?: string;
  upazila?: string;
  role: string;
  status: string;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

function toHeaders(req: Request): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === "string") headers.set(key, value);
    else if (Array.isArray(value)) headers.set(key, value.join(", "));
  }
  return headers;
}

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header?.toLowerCase().startsWith("bearer ")) return null;
  const token = header.slice(7).trim();
  return token || null;
}

async function resolveUserId(req: Request): Promise<string | null> {
  const token = getBearerToken(req);
  if (!token) return null;

  // Domain APIs accept BetterAuth-issued JWTs. They carry the subject (user id)
  // and signed role claims; the user is still reloaded from MongoDB below so
  // role/status changes take effect immediately.
  if (token.split(".").length === 3) {
    try {
      const verified = await auth.api.verifyJWT({ body: { token } });
      const payload = (verified as { payload?: { sub?: string } } | null)?.payload;
      if (payload?.sub) return payload.sub;
    } catch {
      // Fall through to the bearer session-token path for compatibility.
    }
  }

  try {
    const session = await auth.api.getSession({ headers: toHeaders(req) });
    return session?.user?.id ?? null;
  } catch {
    return null;
  }
}

function serializeUser(doc: Record<string, any>): AuthUser {
  return {
    id: doc._id?.toString() ?? String(doc.id ?? ""),
    name: doc.name ?? "",
    email: doc.email ?? "",
    avatar: doc.avatar || doc.image || "",
    bloodGroup: doc.bloodGroup || "",
    district: doc.district || "",
    upazila: doc.upazila || "",
    role: doc.role || "donor",
    status: doc.status || "active",
  };
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const userId = await resolveUserId(req);
    const objectId = parseObjectId(userId);
    if (!objectId) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    const user = await usersCollection().findOne({ _id: new ObjectId(objectId) });
    if (!user) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    const authUser = serializeUser(user);
    if (authUser.status !== "active") {
      res.status(403).json({ success: false, message: "Your account has been blocked" });
      return;
    }

    req.user = authUser;
    next();
  } catch (error) {
    console.error("Authentication failed:", error);
    res.status(401).json({ success: false, message: "Unauthorized" });
  }
}

export function requireRole(...roles: string[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const user = req.user;
    if (!user) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }
    if (user.status !== "active") {
      res.status(403).json({ success: false, message: "Your account has been blocked" });
      return;
    }
    if (!roles.includes(user.role)) {
      res.status(403).json({ success: false, message: "Forbidden" });
      return;
    }
    next();
  };
}
