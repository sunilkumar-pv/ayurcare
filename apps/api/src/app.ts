import path from "node:path";
import { toNodeHandler } from "better-auth/node";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { env } from "./env.ts";
import { auth } from "./lib/auth.ts";
import { logger } from "./lib/logger.ts";
import { errorHandler, notFound } from "./middleware/error.ts";
import { originCheck } from "./middleware/origin.ts";
import { healthRouter } from "./routes/health.ts";
import { meRouter } from "./routes/me.ts";
import { usersRouter } from "./routes/users.ts";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(pinoHttp({ logger }));
  // Must come before express.json(): Better Auth reads the raw request body itself.
  app.all("/api/auth/*splat", toNodeHandler(auth));
  app.use(express.json({ limit: "1mb" }));

  const api = express.Router();
  api.use(originCheck);
  api.use("/health", healthRouter);
  api.use("/me", meRouter);
  api.use("/users", usersRouter);
  app.use("/api/v1", api);

  // Unknown API routes get the standard JSON 404.
  app.use("/api", notFound);

  // In production the same server serves the built React app (one domain, no CORS).
  if (env.NODE_ENV === "production") {
    const webDist = path.resolve(import.meta.dir, "../../web/dist");
    app.use(express.static(webDist));
    app.get("/*splat", (_req, res) => res.sendFile(path.join(webDist, "index.html")));
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
