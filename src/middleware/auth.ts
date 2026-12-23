import type { NextFunction, Request, Response } from "express";
import { auth } from "../auth.js";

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

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const result = await auth.api.getSession({ headers: toHeaders(req) });
    if (!result?.user) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }
    req.user = result.user as AuthUser;
    next();
  } catch {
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
    if (!roles.includes(user.role)) {
      res.status(403).json({ success: false, message: "Forbidden" });
      return;
    }
    if (user.status !== "active") {
      res.status(403).json({ success: false, message: "Your account has been blocked" });
      return;
    }
    next();
  };
}
