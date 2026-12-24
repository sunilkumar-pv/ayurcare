import { Router } from "express";
import type { HealthResponse } from "@ayurcare/shared";
import { AppError } from "../lib/errors.ts";
import { prisma } from "../lib/prisma.ts";

export const healthRouter = Router();

healthRouter.get("/", async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (err) {
    req.log.error({ err }, "Database health check failed");
    throw new AppError(503, "DB_UNAVAILABLE", "Database is not reachable");
  }
  const body: HealthResponse = { status: "ok", db: "ok", uptime: process.uptime() };
  res.json(body);
});
