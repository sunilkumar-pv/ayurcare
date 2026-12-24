import { fromNodeHeaders } from "better-auth/node";
import type { RequestHandler } from "express";
import { type CurrentUser, type Role, roleSchema } from "@ayurcare/shared";
import { auth } from "../lib/auth.ts";
import { AppError } from "../lib/errors.ts";
import { prisma } from "../lib/prisma.ts";

declare global {
  namespace Express {
    interface Request {
      /** Set by requireAuth. */
      user?: CurrentUser;
    }
  }
}

// Activity keeps extending a session, so this caps its total length: everyone logs in daily.
export const SESSION_MAX_MS = 12 * 60 * 60 * 1000;

const unauthenticated = () => new AppError(401, "UNAUTHENTICATED", "Please log in");
const forbidden = () => new AppError(403, "FORBIDDEN", "You are not allowed to do this");

export const requireAuth: RequestHandler = async (req, res, next) => {
  const { headers, response: result } = await auth.api.getSession({
    headers: fromNodeHeaders(req.headers),
    returnHeaders: true,
  });
  if (!result || result.user.banned) throw unauthenticated();

  const { session, user } = result;
  if (Date.now() - session.createdAt.getTime() > SESSION_MAX_MS) {
    await prisma.session.deleteMany({ where: { id: session.id } });
    throw unauthenticated();
  }

  const role = roleSchema.safeParse(user.role);
  if (!role.success) throw forbidden();

  // When activity extends the session, the browser's cookie must be extended too.
  const cookies = headers.getSetCookie();
  if (cookies.length > 0) res.append("Set-Cookie", cookies);

  req.user = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: role.data,
    mustChangePassword: user.mustChangePassword,
  };
  next();
};

/** Use after requireAuth. */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw unauthenticated();
    if (!roles.includes(req.user.role)) throw forbidden();
    next();
  };
}

/** Use after requireAuth on every protected route except /me, which the login screen needs. */
export const requirePasswordChanged: RequestHandler = (req, _res, next) => {
  if (!req.user) throw unauthenticated();
  if (req.user.mustChangePassword) {
    throw new AppError(403, "PASSWORD_CHANGE_REQUIRED", "Please change your password first");
  }
  next();
};
