import type { RequestHandler } from "express";
import { env } from "../env.ts";
import { AppError } from "../lib/errors.ts";

const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];

/**
 * CSRF protection: rejects changes sent by another website. Browsers always send Origin with those;
 * tools such as curl don't, and they can't use someone's cookie anyway.
 */
export const originCheck: RequestHandler = (req, _res, next) => {
  const { origin } = req.headers;
  if (origin && origin !== env.APP_ORIGIN && !SAFE_METHODS.includes(req.method)) {
    throw new AppError(403, "INVALID_ORIGIN", "This request came from another website");
  }
  next();
};
