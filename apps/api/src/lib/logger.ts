import pino from "pino";
import { env } from "../env.ts";

export const logger = pino({
  level: env.NODE_ENV === "test" ? "silent" : env.LOG_LEVEL,
  redact: [
    "req.headers.cookie",
    "req.headers.authorization",
    "req.headers.referer", // can hold a patient search, like the URL below
    'res.headers["set-cookie"]',
  ],
});

type LoggedRequest = { url: string; query?: unknown };

/** Leaves the query string out of the request log: patient searches hold names and phone numbers. */
export function withoutQuery(req: LoggedRequest) {
  req.url = req.url.split("?")[0]!;
  req.query = undefined;
  return req;
}
