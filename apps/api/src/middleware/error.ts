import type { ErrorRequestHandler, RequestHandler } from "express";
import type { ApiError } from "@ayurcare/shared";
import { ZodError } from "zod";
import { AppError } from "../lib/errors.ts";

export const notFound: RequestHandler = (req, _res, next) => {
  next(
    new AppError(
      404,
      "NOT_FOUND",
      `Route ${req.method} ${req.originalUrl.split("?")[0]} not found`,
    ),
  );
};

// Express 5 forwards rejected promises from async handlers here automatically.
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  let body: ApiError;
  let status: number;

  if (err instanceof AppError) {
    status = err.status;
    body = { error: { code: err.code, message: err.message, details: err.details } };
  } else if (err instanceof ZodError) {
    status = 400;
    body = { error: { code: "VALIDATION_ERROR", message: "Invalid request", details: err.issues } };
  } else if (err?.type === "entity.too.large") {
    status = 413;
    body = { error: { code: "TOO_LARGE", message: "The file or request is too large" } };
  } else {
    status = 500;
    req.log?.error({ err }, "Unhandled error");
    body = { error: { code: "INTERNAL_ERROR", message: "Something went wrong" } };
  }

  res.status(status).json(body);
};
