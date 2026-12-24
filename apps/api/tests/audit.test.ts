import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  type ApiError,
  auditLogListResponseSchema,
  Role,
  userResponseSchema,
} from "@ayurcare/shared";
import { createApp } from "../src/app.ts";
import { env } from "../src/env.ts";
import { auth } from "../src/lib/auth.ts";
import { prisma } from "../src/lib/prisma.ts";

const runId = crypto.randomUUID();
const adminId = crypto.randomUUID();
const adminEmail = `audit-${runId}@test.local`;
const password = "correct-horse-1";

let server: Server;
let baseUrl: string;
let adminCookie: string;

const cookieOf = (res: Response) => res.headers.get("set-cookie")?.split(";")[0] ?? "";

const send = (method: string, path: string, body?: unknown, cookie = adminCookie) =>
  fetch(`${baseUrl}/api${path}`, {
    method,
    // The forged address must be ignored.
    headers: {
      "content-type": "application/json",
      origin: env.APP_ORIGIN,
      cookie,
      "x-client-ip": "6.6.6.6",
      "x-forwarded-for": "6.6.6.6",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

async function signIn(email: string, withPassword: string) {
  const res = await send("POST", "/auth/sign-in/email", { email, password: withPassword }, "");
  expect(res.status).toBe(200);
  return cookieOf(res);
}

async function logs(query: string) {
  const res = await send("GET", `/v1/audit-logs?${query}`);
  expect(res.status).toBe(200);
  return auditLogListResponseSchema.parse(await res.json());
}

async function createUser(name: string) {
  const email = `${name}-${runId}@test.local`;
  const res = await send("POST", "/v1/users", { name, email, role: Role.STAFF });
  expect(res.status).toBe(201);
  return userResponseSchema.parse(await res.json()).data;
}

beforeAll(async () => {
  const hash = await (await auth.$context).password.hash(password);
  await prisma.user.create({
    data: {
      id: adminId,
      name: "Audit Admin",
      email: adminEmail,
      role: Role.ADMIN,
      accounts: { create: { providerId: "credential", accountId: adminId, password: hash } },
    },
  });
  server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
  adminCookie = await signIn(adminEmail, password);
});

afterAll(async () => {
  server.close();
  const users = { email: { endsWith: `${runId}@test.local` }, deletedAt: undefined };
  const ids = (await prisma.user.findMany({ where: users, select: { id: true } })).map((u) => u.id);
  await prisma.auditLog.deleteMany({
    where: { OR: [{ userId: { in: ids } }, { entityId: { in: ids } }] },
  });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
});

describe("audit log", () => {
  test("records login, password change and logout with the real address, but no passwords", async () => {
    const user = await createUser("session");
    let cookie = await signIn(user.email, "123456");
    const changed = await send(
      "POST",
      "/auth/change-password",
      { currentPassword: "123456", newPassword: "my-new-pass-1", revokeOtherSessions: true },
      cookie,
    );
    expect(changed.status).toBe(200);
    cookie = cookieOf(changed);
    expect((await send("POST", "/auth/sign-out", {}, cookie)).status).toBe(200);

    const { data } = await logs(`userId=${user.id}`);
    expect(data.map((log) => log.action)).toEqual(["LOGOUT", "UPDATE", "LOGIN"]);
    expect(data[1]?.changes).toEqual({ after: { password: "changed" } });
    for (const log of data) expect(["127.0.0.1", "::1"]).toContain(log.ipAddress ?? "none");
  });

  test("a failed login records nothing", async () => {
    const user = await createUser("failed");
    await send("POST", "/auth/sign-in/email", { email: user.email, password: "wrong-one-1" }, "");
    expect((await logs(`userId=${user.id}`)).data).toEqual([]);
  });

  test("records every change to a user, with only the changed fields", async () => {
    const { id, email } = await createUser("changed");
    const url = `/v1/users/${id}`;
    await send("PATCH", url, { name: "Renamed", email });
    await send("PATCH", url, { name: "Renamed", email }); // nothing changed, so no entry
    await send("PATCH", `${url}/role`, { role: Role.DOCTOR });
    await send("POST", `${url}/reset-password`, {});
    await send("POST", `${url}/deactivate`, {});
    await send("DELETE", url);

    const { data } = await logs(`entity=user&entityId=${id}`);
    const final = { name: "Renamed", email, phone: null, role: "doctor", active: false };
    expect(data.map(({ action, changes }) => ({ action, changes }))).toEqual([
      { action: "DELETE", changes: { before: final } },
      { action: "UPDATE", changes: { before: { active: true }, after: { active: false } } },
      { action: "UPDATE", changes: { after: { password: "reset to default" } } },
      { action: "UPDATE", changes: { before: { role: "staff" }, after: { role: "doctor" } } },
      { action: "UPDATE", changes: { before: { name: "changed" }, after: { name: "Renamed" } } },
      {
        action: "CREATE",
        changes: { after: { name: "changed", email, phone: null, role: "staff", active: true } },
      },
    ]);
    // A deleted user is still named.
    expect(data[0]).toMatchObject({ entityName: "Renamed", user: { email: adminEmail } });
  });

  test("a rejected change records nothing", async () => {
    const { id } = await createUser("rejected");
    expect((await send("PATCH", `/v1/users/${id}`, { email: adminEmail })).status).toBe(409);
    expect((await logs(`entityId=${id}&action=UPDATE`)).meta.total).toBe(0);
  });

  test("filters by day in Indian time", async () => {
    const at = new Date("2020-03-10T19:00:00Z"); // 00:30 on 11 March in India
    await prisma.auditLog.create({
      data: { userId: adminId, action: "VIEW", entity: "user", entityId: adminId, createdAt: at },
    });
    const total = async (day: string) =>
      (await logs(`userId=${adminId}&from=${day}&to=${day}`)).meta.total;
    expect(await total("2020-03-10")).toBe(0);
    expect(await total("2020-03-11")).toBe(1);
    expect((await send("GET", "/v1/audit-logs?from=11-03-2020")).status).toBe(400);
  });

  test("only admins can read it", async () => {
    expect((await send("GET", "/v1/audit-logs", undefined, "")).status).toBe(401);
    for (const role of [Role.DOCTOR, Role.STAFF, Role.PATIENT]) {
      const user = await createUser(`reader-${role}`);
      await prisma.user.update({
        where: { id: user.id },
        data: { role, mustChangePassword: false },
      });
      const cookie = await signIn(user.email, "123456");
      const res = await send("GET", "/v1/audit-logs", undefined, cookie);
      expect(res.status).toBe(403);
      expect(((await res.json()) as ApiError).error.code).toBe("FORBIDDEN");
    }
  });
});
