import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  type ApiError,
  Role,
  userListResponseSchema,
  userResponseSchema,
  userSessionsResponseSchema,
} from "@ayurcare/shared";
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
    expect(Object.keys(raw.data[0]!).sort()).toEqual([
      "active",
      "email",
      "id",
      "isSystem",
      "name",
      "phone",
      "role",
    ]);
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

  test.each([Role.DOCTOR, Role.STAFF])(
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

  test.each([Role.ADMIN, Role.PATIENT])("can't create a user with the role %s", async (role) => {
    const input = newUser(`not-${role}`, role);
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
    expect(results.map((res) => res.status).sort((a, b) => a - b)).toEqual([201, 409]);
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

describe("managing a user", () => {
  let id: string;
  let userEmail: string;

  const call = (method: string, path = "", body?: unknown, headers: Record<string, string> = {}) =>
    fetch(`${baseUrl}/api/v1/users/${id}${path}`, {
      method,
      headers: { "content-type": "application/json", cookie, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  /** Logs the user in and returns a check of whether that session still works. */
  async function startSession() {
    const res = await signIn(userEmail, "123456");
    expect(res.status).toBe(200);
    const userCookie = res.headers.get("set-cookie")?.split(";")[0] ?? "";
    return async () =>
      (await fetch(`${baseUrl}/api/v1/me`, { headers: { cookie: userCookie } })).status;
  }

  beforeEach(async () => {
    userEmail = `managed-${crypto.randomUUID()}-${runId}@test.local`;
    const res = await post({ name: "Managed", email: userEmail, phone: "", role: Role.STAFF });
    expect(res.status).toBe(201);
    id = userResponseSchema.parse(await res.json()).data.id;
  });

  test("shows and edits details, storing the email in lower case", async () => {
    const changed = `changed-${crypto.randomUUID()}-${runId}@test.local`;
    const res = await call("PATCH", "", { email: changed.toUpperCase(), phone: "+91 98765 43210" });
    expect(res.status).toBe(200);
    const { data } = userResponseSchema.parse(await (await call("GET")).json());
    expect(data).toMatchObject({ name: "Managed", email: changed, phone: "+91 98765 43210" });
    expect((await signIn(changed, "123456")).status).toBe(200);
    await expectError(await call("PATCH", "", { email }), 409, "EMAIL_TAKEN");
    await expectError(await call("PATCH", "", { phone: "abc" }), 400, "VALIDATION_ERROR");
  });

  test("deactivating logs the user out and blocks login until reactivated", async () => {
    const status = await startSession();
    expect(await status()).toBe(200);
    expect((await call("POST", "/deactivate")).status).toBe(200);
    expect(await status()).toBe(401);
    expect((await signIn(userEmail, "123456")).status).toBe(403);
    expect((await call("POST", "/activate")).status).toBe(200);
    expect((await signIn(userEmail, "123456")).status).toBe(200);
  });

  test("changing the role logs the user out, and only allows doctor and staff", async () => {
    const status = await startSession();
    const res = await call("PATCH", "/role", { role: Role.DOCTOR });
    expect(userResponseSchema.parse(await res.json()).data.role).toBe(Role.DOCTOR);
    expect(await status()).toBe(401);
    await expectError(await call("PATCH", "/role", { role: Role.ADMIN }), 400, "VALIDATION_ERROR");
    await prisma.user.update({ where: { id }, data: { role: Role.PATIENT } });
    await expectError(await call("PATCH", "/role", { role: Role.STAFF }), 409, "PATIENT_ROLE");
  });

  test("resetting the password restores the default one and forces a change", async () => {
    const status = await startSession();
    const hash = await (await auth.$context).password.hash("forgotten-1");
    await prisma.account.updateMany({ where: { userId: id }, data: { password: hash } });
    await prisma.user.update({ where: { id }, data: { mustChangePassword: false } });
    expect((await call("POST", "/reset-password")).status).toBe(200);
    expect(await status()).toBe(401);
    expect((await signIn(userEmail, "forgotten-1")).status).toBe(401);
    expect((await signIn(userEmail, "123456")).status).toBe(200);
    const user = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(user.mustChangePassword).toBe(true);
  });

  test("deleting keeps the row, hides the user, blocks login and frees the email", async () => {
    const status = await startSession();
    expect((await call("DELETE")).status).toBe(204);
    expect(await status()).toBe(401);
    expect((await signIn(userEmail, "123456")).status).toBe(401);
    await expectError(await call("GET"), 404, "NOT_FOUND");
    const list = userListResponseSchema.parse(await (await get(`?q=${userEmail}`)).json());
    expect(list.meta.total).toBe(0);
    const row = await prisma.user.findFirst({ where: { id, deletedAt: { not: null } } });
    expect(row?.deletedBy).toBeString();

    expect((await post({ name: "Again", email: userEmail, role: Role.STAFF })).status).toBe(201);
    expect((await signIn(userEmail, "123456")).status).toBe(200);
  });

  test("the system admin can't be deactivated, deleted, reset or given another role", async () => {
    await prisma.user.update({ where: { id }, data: { isSystem: true } });
    const status = await startSession();
    await expectError(await call("POST", "/deactivate"), 409, "SYSTEM_USER");
    await expectError(await call("DELETE"), 409, "SYSTEM_USER");
    await expectError(await call("POST", "/reset-password"), 409, "SYSTEM_USER");
    await expectError(await call("PATCH", "/role", { role: Role.STAFF }), 409, "SYSTEM_USER");
    expect(await status()).toBe(200);
  });

  test("lists active sessions without their tokens, and ends them all", async () => {
    const status = await startSession();
    await startSession();
    const list = async () => {
      const res = await call("GET", "/sessions");
      expect(res.status).toBe(200);
      return userSessionsResponseSchema.strict().parse(await res.json()).data;
    };
    const sessions = await list();
    expect(sessions).toHaveLength(2);
    expect(["127.0.0.1", "::1"]).toContain(sessions[0]?.ipAddress ?? "none");
    const raw = await (await call("GET", "/sessions")).text();
    const rows = await prisma.session.findMany({ where: { userId: id } });
    for (const { token } of rows) expect(raw).not.toContain(token);

    // Older than the 12-hour maximum, so no longer active.
    await prisma.session.update({
      where: { id: rows[0]!.id },
      data: { createdAt: new Date(Date.now() - 13 * 3_600_000) },
    });
    expect(await list()).toHaveLength(1);

    expect((await call("DELETE", "/sessions")).status).toBe(204);
    expect(await status()).toBe(401);
    expect(await list()).toEqual([]);
    const logged = await prisma.auditLog.findMany({ where: { entityId: id, action: "UPDATE" } });
    expect(logged.map((log) => log.changes)).toEqual([{ after: { sessions: "ended" } }]);
    expect((await signIn(userEmail, "123456")).status).toBe(200);

    await prisma.user.update({ where, data: { role: Role.STAFF } });
    await expectError(await call("GET", "/sessions"), 403, "FORBIDDEN");
    await expectError(await call("DELETE", "/sessions"), 403, "FORBIDDEN");
  });

  test("filters the list by search text, role and status", async () => {
    const total = async (query: string) =>
      userListResponseSchema.parse(
        await (await get(`?q=${userEmail.toUpperCase()}&${query}`)).json(),
      ).meta.total;
    expect(await total("role=staff&status=active")).toBe(1);
    expect(await total("role=doctor")).toBe(0);
    expect(await total("status=deactivated")).toBe(0);
    await call("POST", "/deactivate");
    expect(await total("status=deactivated")).toBe(1);
  });

  test("rejects other roles, bad ids and requests from another website", async () => {
    await expectError(
      await call("DELETE", "", undefined, { origin: "https://evil.example" }),
      403,
      "INVALID_ORIGIN",
    );
    await prisma.user.update({ where, data: { role: Role.STAFF } });
    await expectError(await call("DELETE"), 403, "FORBIDDEN");
    await prisma.user.update({ where, data: { role: Role.ADMIN } });
    id = "not-a-uuid";
    await expectError(await call("GET"), 400, "VALIDATION_ERROR");
  });
});
