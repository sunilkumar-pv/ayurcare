import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { type ApiError, Role, userListResponseSchema } from "@ayurcare/shared";
import { createApp } from "../src/app.ts";
import { env } from "../src/env.ts";
import { auth } from "../src/lib/auth.ts";
import { prisma } from "../src/lib/prisma.ts";

const email = `users-${crypto.randomUUID()}@test.local`;
const password = "correct-horse-1";
const where = { email };

let server: Server;
let baseUrl: string;
let cookie: string;

const get = (query = "", headers: Record<string, string> = { cookie }) =>
  fetch(`${baseUrl}/api/v1/users${query}`, { headers });

async function expectError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(((await res.json()) as ApiError).error.code).toBe(code);
}

beforeAll(async () => {
  const id = crypto.randomUUID();
  const hash = await (await auth.$context).password.hash(password);
  await prisma.user.create({
    data: {
      id,
      name: "Users Test",
      email,
      role: Role.ADMIN,
      accounts: { create: { providerId: "credential", accountId: id, password: hash } },
    },
  });
  server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;

  const res = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: env.APP_ORIGIN },
    body: JSON.stringify({ email, password }),
  });
  expect(res.status).toBe(200);
  cookie = res.headers.get("set-cookie")?.split(";")[0] ?? "";
});

beforeEach(async () => {
  await prisma.user.update({ where, data: { role: Role.ADMIN, mustChangePassword: false } });
});

afterAll(async () => {
  server.close();
  await prisma.user.deleteMany({ where });
});

describe("GET /api/v1/users", () => {
  test("returns a page of users to an admin, without extra fields", async () => {
    const res = await get("?pageSize=1");
    expect(res.status).toBe(200);
    const body = userListResponseSchema.parse(await res.clone().json());
    expect(body.data).toHaveLength(1);
    expect(body.meta).toMatchObject({ page: 1, pageSize: 1 });
    expect(body.meta.total).toBeGreaterThanOrEqual(1);
    const raw = (await res.json()) as { data: object[] };
    expect(Object.keys(raw.data[0]!).sort()).toEqual(["active", "email", "id", "name", "role"]);
  });

  test("rejects a request with no session", async () => {
    await expectError(await get("", {}), 401, "UNAUTHENTICATED");
  });

  test.each([Role.DOCTOR, Role.STAFF, Role.PATIENT])("rejects a %s", async (role) => {
    await prisma.user.update({ where, data: { role } });
    await expectError(await get(), 403, "FORBIDDEN");
  });

  test("rejects an admin who still has the default password", async () => {
    await prisma.user.update({ where, data: { mustChangePassword: true } });
    await expectError(await get(), 403, "PASSWORD_CHANGE_REQUIRED");
  });

  test.each(["?page=0", "?pageSize=101", "?page=abc"])("rejects %s", async (query) => {
    await expectError(await get(query), 400, "VALIDATION_ERROR");
  });
});
