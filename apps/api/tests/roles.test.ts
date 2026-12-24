import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { type ApiError, meResponseSchema, Role } from "@ayurcare/shared";
import { createApp } from "../src/app.ts";
import { env } from "../src/env.ts";
import { auth } from "../src/lib/auth.ts";
import { prisma } from "../src/lib/prisma.ts";
import { requireAuth, requireRole } from "../src/middleware/auth.ts";
import { errorHandler } from "../src/middleware/error.ts";
import express from "express";

const email = `roles-${crypto.randomUUID()}@test.local`;
const password = "correct-horse-1";
const where = { email };
const HOUR = 3_600_000;

let server: Server;
let baseUrl: string;
let cookie: string;

beforeAll(async () => {
  const id = crypto.randomUUID();
  const hash = await (await auth.$context).password.hash(password);
  await prisma.user.create({
    data: {
      id,
      name: "Roles Test",
      email,
      accounts: { create: { providerId: "credential", accountId: id, password: hash } },
    },
  });

  // No real route uses requireRole yet, so guard a test-only one next to the real app.
  const app = express();
  app.get("/admin-only", requireAuth, requireRole(Role.ADMIN), (_req, res) => {
    res.json({ ok: true });
  });
  app.use("/admin-only", errorHandler);
  app.use(createApp());

  server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

beforeEach(async () => {
  await prisma.user.update({ where, data: { role: Role.STAFF, banned: false } });
  await prisma.session.deleteMany({ where: { user: where } });
  const res = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: env.APP_ORIGIN },
    body: JSON.stringify({ email, password }),
  });
  expect(res.status).toBe(200);
  cookie = res.headers.get("set-cookie")?.split(";")[0] ?? "";
});

afterAll(async () => {
  server.close();
  await prisma.user.deleteMany({ where });
});

const get = (path: string, headers: Record<string, string> = { cookie }) =>
  fetch(`${baseUrl}${path}`, { headers });

async function expectError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(((await res.json()) as ApiError).error.code).toBe(code);
}

describe("requireAuth", () => {
  test("rejects a request with no session", async () => {
    await expectError(await get("/api/v1/me", {}), 401, "UNAUTHENTICATED");
  });

  test("GET /api/v1/me returns the user and role", async () => {
    const res = await get("/api/v1/me");
    expect(res.status).toBe(200);
    expect(meResponseSchema.parse(await res.json()).data).toMatchObject({ email, role: "staff" });
  });

  test("rejects a banned user's existing session", async () => {
    await prisma.user.update({ where, data: { banned: true } });
    await expectError(await get("/api/v1/me"), 401, "UNAUTHENTICATED");
  });

  test("rejects and deletes a session older than 12 hours", async () => {
    await prisma.session.updateMany({
      where: { user: where },
      data: { createdAt: new Date(Date.now() - 12.1 * HOUR) },
    });
    await expectError(await get("/api/v1/me"), 401, "UNAUTHENTICATED");
    expect(await prisma.session.count({ where: { user: where } })).toBe(0);
  });

  test("activity extends both the session and the browser cookie", async () => {
    await prisma.session.updateMany({
      where: { user: where },
      data: { expiresAt: new Date(Date.now() + HOUR) },
    });
    const res = await get("/api/v1/me");
    expect(res.headers.get("set-cookie")).toContain("Max-Age=7200");
    const session = await prisma.session.findFirstOrThrow({ where: { user: where } });
    expect(session.expiresAt.getTime()).toBeGreaterThan(Date.now() + 1.9 * HOUR);
  });
});

describe("requireRole", () => {
  test("rejects the wrong role and allows the right one", async () => {
    await expectError(await get("/admin-only", {}), 401, "UNAUTHENTICATED");
    await expectError(await get("/admin-only"), 403, "FORBIDDEN");
    await prisma.user.update({ where, data: { role: Role.ADMIN } });
    expect((await get("/admin-only")).status).toBe(200);
  });

  test("a user without a valid role is rejected", async () => {
    await prisma.user.update({ where, data: { role: null } });
    await expectError(await get("/api/v1/me"), 403, "FORBIDDEN");
  });

  test("the admin plugin's HTTP routes are disabled, even for admins", async () => {
    await prisma.user.update({ where, data: { role: Role.ADMIN } });
    expect((await get("/api/auth/admin/list-users")).status).toBe(404);
  });
});
