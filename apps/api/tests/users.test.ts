import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { type ApiError, Role, userListResponseSchema, userResponseSchema } from "@ayurcare/shared";
import { createApp } from "../src/app.ts";
import { env } from "../src/env.ts";
import { auth } from "../src/lib/auth.ts";
import { prisma } from "../src/lib/prisma.ts";

const runId = crypto.randomUUID();
const email = `users-${runId}@test.local`;
const password = "correct-horse-1";
const where = { email };

let server: Server;
let baseUrl: string;
let cookie: string;

const get = (query = "", headers: Record<string, string> = { cookie }) =>
  fetch(`${baseUrl}/api/v1/users${query}`, { headers });

const post = (body: unknown, headers: Record<string, string> = { cookie }) =>
  fetch(`${baseUrl}/api/v1/users`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

const signIn = (as: string, withPassword: string) =>
  fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: env.APP_ORIGIN },
    body: JSON.stringify({ email: as, password: withPassword }),
  });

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

  const res = await signIn(email, password);
  expect(res.status).toBe(200);
  cookie = res.headers.get("set-cookie")?.split(";")[0] ?? "";
});

beforeEach(async () => {
  await prisma.user.update({ where, data: { role: Role.ADMIN, mustChangePassword: false } });
});

afterAll(async () => {
  server.close();
  await prisma.user.deleteMany({ where: { email: { endsWith: `${runId}@test.local` } } });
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

describe("POST /api/v1/users", () => {
  const newUser = (prefix: string, role: string = Role.STAFF) => ({
    name: "New User",
    email: `${prefix}-${runId}@test.local`,
    role,
  });
  const countOf = (user: { email: string }) => prisma.user.count({ where: { email: user.email } });

  test.each([Role.DOCTOR, Role.STAFF, Role.PATIENT])(
    "an admin creates a %s, who can log in and must change the password",
    async (role) => {
      const input = newUser(`create-${role}`, role);
      const res = await post(input);
      expect(res.status).toBe(201);
      const { data } = userResponseSchema.parse(await res.json());
      expect(data).toMatchObject({ ...input, active: true });
      const saved = await prisma.user.findUniqueOrThrow({ where: { id: data.id } });
      expect(saved.mustChangePassword).toBe(true);
      expect((await signIn(input.email, "123456")).status).toBe(200);
    },
  );

  test("can't create an admin", async () => {
    const input = newUser("admin", Role.ADMIN);
    await expectError(await post(input), 400, "VALIDATION_ERROR");
    expect(await countOf(input)).toBe(0);
  });

  test("rejects an email that is in use, whatever its case", async () => {
    const taken = { ...newUser("any"), email: email.toUpperCase() };
    await expectError(await post(taken), 409, "EMAIL_TAKEN");
  });

  test("two requests at once create only one user", async () => {
    const input = newUser("race");
    const results = await Promise.all([post(input), post(input)]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(await countOf(input)).toBe(1);
  });

  test("rejects a request with no session", async () => {
    const input = newUser("anonymous");
    await expectError(await post(input, {}), 401, "UNAUTHENTICATED");
    expect(await countOf(input)).toBe(0);
  });

  test.each([Role.DOCTOR, Role.STAFF, Role.PATIENT])("rejects a %s", async (role) => {
    await prisma.user.update({ where, data: { role } });
    const input = newUser(`by-${role}`);
    await expectError(await post(input), 403, "FORBIDDEN");
    expect(await countOf(input)).toBe(0);
  });
});
