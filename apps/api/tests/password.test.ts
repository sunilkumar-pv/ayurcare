import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { type ApiError, type MeResponse, Role } from "@ayurcare/shared";
import express from "express";
import { createApp } from "../src/app.ts";
import { env } from "../src/env.ts";
import { auth } from "../src/lib/auth.ts";
import { prisma } from "../src/lib/prisma.ts";
import { requireAuth, requirePasswordChanged } from "../src/middleware/auth.ts";
import { errorHandler } from "../src/middleware/error.ts";

const email = `password-${crypto.randomUUID()}@test.local`;
const where = { email };
const defaultPassword = "123456";
const newPassword = "my-new-pass-1";

let server: Server;
let baseUrl: string;
let cookie: string;

const post = (path: string, body: unknown) =>
  fetch(`${baseUrl}/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: env.APP_ORIGIN, cookie: cookie ?? "" },
    body: JSON.stringify(body),
  });
const get = (path: string) => fetch(`${baseUrl}${path}`, { headers: { cookie } });
const mustChange = async () =>
  (await prisma.user.findUniqueOrThrow({ where })).mustChangePassword;

beforeAll(async () => {
  // No real route uses requirePasswordChanged yet, so guard a test-only one.
  const app = express();
  app.get("/protected", requireAuth, requirePasswordChanged, (_req, res) => {
    res.json({ ok: true });
  });
  app.use("/protected", errorHandler);
  app.use(createApp());
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

beforeEach(async () => {
  await prisma.user.deleteMany({ where });
  const id = crypto.randomUUID();
  const hash = await (await auth.$context).password.hash(defaultPassword);
  await prisma.user.create({
    data: {
      id,
      name: "Password Test",
      email,
      role: Role.STAFF,
      mustChangePassword: true,
      accounts: { create: { providerId: "credential", accountId: id, password: hash } },
    },
  });
  cookie = "";
  const res = await post("/sign-in/email", { email, password: defaultPassword });
  expect(res.status).toBe(200);
  cookie = res.headers.get("set-cookie")?.split(";")[0] ?? "";
});

afterAll(async () => {
  server.close();
  await prisma.user.deleteMany({ where });
});

describe("forced password change", () => {
  test("blocks protected routes but not /me until the password is changed", async () => {
    const blocked = await get("/protected");
    expect(blocked.status).toBe(403);
    expect(((await blocked.json()) as ApiError).error.code).toBe("PASSWORD_CHANGE_REQUIRED");
    const me = await get("/api/v1/me");
    expect(me.status).toBe(200);
    expect(((await me.json()) as MeResponse).data.mustChangePassword).toBe(true);

    const changed = await post("/change-password", {
      currentPassword: defaultPassword,
      newPassword,
      revokeOtherSessions: true,
    });
    expect(changed.status).toBe(200);
    cookie = changed.headers.get("set-cookie")?.split(";")[0] ?? "";
    expect((await get("/protected")).status).toBe(200);
    expect(await mustChange()).toBe(false);
  });

  test.each(["abc", "123456", "12345678", "abcdefgh", "abc1234"])(
    "rejects the weak password %s",
    async (weak) => {
      const res = await post("/change-password", {
        currentPassword: defaultPassword,
        newPassword: weak,
      });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { code: string }).code).toBe("WEAK_PASSWORD");
      expect(await mustChange()).toBe(true);
    },
  );

  test("the session tells the web app whether the password must be changed", async () => {
    const flag = async () => {
      const session = (await (await get("/api/auth/get-session")).json()) as {
        user: { mustChangePassword: boolean };
      };
      return session.user.mustChangePassword;
    };
    expect(await flag()).toBe(true);
    const res = await post("/change-password", { currentPassword: defaultPassword, newPassword });
    expect(res.status).toBe(200);
    expect(await flag()).toBe(false);
  });

  test("a wrong current password doesn't clear the flag", async () => {
    const res = await post("/change-password", { currentPassword: "wrong-one-1", newPassword });
    expect(res.status).toBe(400);
    expect(await mustChange()).toBe(true);
  });

  test("a user can't clear the flag through update-user", async () => {
    await post("/update-user", { name: "Renamed", mustChangePassword: false });
    expect(await mustChange()).toBe(true);
  });

  test("signing out still works", async () => {
    expect((await post("/sign-out", {})).status).toBe(200);
    expect((await get("/api/v1/me")).status).toBe(401);
  });
});
