import path from "node:path";
import { toNodeHandler } from "better-auth/node";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { env } from "./env.ts";
import { auth } from "./lib/auth.ts";
import { logger, withoutQuery } from "./lib/logger.ts";
import { setClientIp } from "./middleware/client-ip.ts";
import { errorHandler, notFound } from "./middleware/error.ts";
import { originCheck } from "./middleware/origin.ts";
import { appointmentsRouter } from "./routes/appointments.ts";
import { attachmentsRouter } from "./routes/attachments.ts";
import { auditLogsRouter } from "./routes/audit-logs.ts";
import { dashboardRouter } from "./routes/dashboard.ts";
import { doctorsRouter } from "./routes/doctors.ts";
import { enquiriesRouter } from "./routes/enquiries.ts";
import { healthRouter } from "./routes/health.ts";
import { holidaysRouter } from "./routes/holidays.ts";
import { leavesRouter } from "./routes/leaves.ts";
import { meRouter } from "./routes/me.ts";
import { patientsRouter } from "./routes/patients.ts";
import { portalRouter } from "./routes/portal.ts";
import { prescriptionsRouter } from "./routes/prescriptions.ts";
import { ratingsRouter } from "./routes/ratings.ts";
import { therapySessionsRouter } from "./routes/therapy-sessions.ts";
import { treatmentsRouter } from "./routes/treatments.ts";
import { usersRouter } from "./routes/users.ts";
import { visitsRouter } from "./routes/visits.ts";
import { websiteRouter } from "./routes/website.ts";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  // In production the client's address comes from Caddy, which runs on a private address.
  if (env.NODE_ENV === "production") {
    app.set("trust proxy", ["loopback", "linklocal", "uniquelocal"]);
  }
  app.use(
    helmet({
      // Added to Helmet's defaults: the website's Contact page shows a Google map.
      contentSecurityPolicy: { directives: { "frame-src": ["https://www.google.com"] } },
    }),
  );
  app.use(pinoHttp({ logger, serializers: { req: withoutQuery } }));
  app.use(setClientIp);
  // Must come before express.json(): Better Auth reads the raw request body itself.
  app.all("/api/auth/*splat", toNodeHandler(auth));
  app.use(express.json({ limit: "1mb" }));

  const api = express.Router();
  api.use(originCheck);
  api.use("/health", healthRouter);
  api.use("/website", websiteRouter);
  api.use("/me", meRouter);
  api.use("/users", usersRouter);
  api.use("/doctors", doctorsRouter);
  api.use("/patients", patientsRouter);
  api.use("/treatments", treatmentsRouter);
  api.use("/visits", visitsRouter);
  api.use("/prescriptions", prescriptionsRouter);
  api.use("/portal", portalRouter);
  api.use("/ratings", ratingsRouter);
  api.use("/enquiries", enquiriesRouter);
  api.use("/therapy-sessions", therapySessionsRouter);
  api.use("/attachments", attachmentsRouter);
  api.use("/holidays", holidaysRouter);
  api.use("/leaves", leavesRouter);
  api.use("/appointments", appointmentsRouter);
  api.use("/dashboard", dashboardRouter);
  api.use("/audit-logs", auditLogsRouter);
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
