import type { RequestHandler } from "express";
import multer from "multer";
import { ATTACHMENT_MAX_BYTES } from "@ayurcare/shared";
import { AppError } from "../lib/errors.ts";

const parseUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: ATTACHMENT_MAX_BYTES, files: 1, fields: 10, fieldSize: 1000 },
  defParamCharset: "utf8", // file names can be in any language
}).single("file");

/** Reads a multipart form with one `file` into req.file. Use after the role checks. */
export const uploadFile: RequestHandler = (req, res, next) => {
  parseUpload(req, res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      return next(new AppError(413, "TOO_LARGE", "The file is larger than 10 MB"));
    }
    // Anything else is a form that isn't valid multipart, or has unexpected fields.
    next(new AppError(400, "INVALID_UPLOAD", "The upload couldn't be read. Please try again"));
  });
};
