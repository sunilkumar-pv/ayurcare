import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  type ApiError,
  type Doctor,
  doctorListResponseSchema,
  doctorResponseSchema,
  Role,
} from "@ayurcare/shared";
import { createApp } from "../src/app.ts";
import { env } from "../src/env.ts";
import { auth } from "../src/lib/auth.ts";
import { prisma } from "../src/lib/prisma.ts";

const runId = crypto.randomUUID();
const password = "correct-horse-1";
const roles = [Role.ADMIN, Role.DOCTOR, Role.STAFF, Role.PATIENT];
const ids = Object.fromEntries(roles.map((role) => [role, crypto.randomUUID()])) as Record<
  Role,
  string
>;
const cookies = {} as Record<Role, string>;

const profile = {
  qualification: "BAMS",
  specialization: "Panchakarma",
  registrationNo: "TEST-1",
  yearsOfExperience: 5,
  bio: "",
};

let server: Server;
let baseUrl: string;

const request = (as: Role | null, path = "", init: RequestInit = {}) =>
  fetch(`${baseUrl}/api/v1/doctors${path}`, {
    ...init,
    headers: { "content-type": "application/json", cookie: as ? cookies[as] : "" },
  });
const put = (as: Role | null, userId: string, body: unknown) =>
  request(as, `/${userId}/profile`, { method: "PUT", body: JSON.stringify(body) });

async function expectError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(((await res.json()) as ApiError).error.code).toBe(code);
}

/** Looks through every page for the test doctor. */
async function findDoctor(as: Role): Promise<Doctor | undefined> {
  for (let page = 1; ; page++) {
    const res = await request(as, `?pageSize=100&page=${page}`);
    expect(res.status).toBe(200);
    const { data, meta } = doctorListResponseSchema.parse(await res.json());
    const found = data.find((doctor) => doctor.id === ids.doctor);
    if (found || page * meta.pageSize >= meta.total) return found;
  }
}

beforeAll(async () => {
  const hash = await (await auth.$context).password.hash(password);
  server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
  for (const role of roles) {
    const id = ids[role];
    const email = `doctors-${role}-${runId}@test.local`;
    await prisma.user.create({
      data: {
        id,
        name: `Test ${role}`,
        email,
        role,
        accounts: { create: { providerId: "credential", accountId: id, password: hash } },
      },
    });
    const res = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: env.APP_ORIGIN },
      body: JSON.stringify({ email, password }),
    });
    cookies[role] = res.headers.get("set-cookie")?.split(";")[0] ?? "";
  }
});

afterAll(async () => {
  server.close();
  const all = Object.values(ids);
  await prisma.auditLog.deleteMany({ where: { userId: { in: all } } });
  await prisma.user.deleteMany({ where: { id: { in: all } } });
});

describe("doctors", () => {
  test("an admin fills in and changes a profile, and both are in the audit log", async () => {
    expect((await findDoctor(Role.ADMIN))?.profile).toBeNull();
    const created = await put(Role.ADMIN, ids.doctor, profile);
    expect(created.status).toBe(200);
    expect(doctorResponseSchema.parse(await created.json()).data.profile).toEqual({
      ...profile,
      bio: null,
    });
    const changed = { ...profile, yearsOfExperience: null, bio: "Hello" };
    expect((await put(Role.ADMIN, ids.doctor, changed)).status).toBe(200);
    expect((await put(Role.ADMIN, ids.doctor, changed)).status).toBe(200); // no change, no entry

    const logs = await prisma.auditLog.findMany({
      where: { entity: "doctor_profile", entityId: ids.doctor },
      orderBy: { createdAt: "asc" },
    });
    expect(logs.map((log) => log.action)).toEqual(["CREATE", "UPDATE"]);
    expect(logs[1]?.changes).toEqual({
      before: { yearsOfExperience: 5, bio: null },
      after: { yearsOfExperience: null, bio: "Hello" },
    });
  });

  test("two first saves at once create one profile", async () => {
    await prisma.doctorProfile.deleteMany({ where: { userId: ids.doctor } });
    const results = await Promise.all([
      put(Role.ADMIN, ids.doctor, profile),
      put(Role.ADMIN, ids.doctor, profile),
    ]);
    expect(results.map((res) => res.status)).toEqual([200, 200]);
    expect(await prisma.doctorProfile.count({ where: { userId: ids.doctor } })).toBe(1);
  });

  test("every logged-in role sees doctors, without contact details", async () => {
    for (const role of roles) {
      const doctor = await findDoctor(role);
      expect(Object.keys(doctor ?? {}).sort()).toEqual(["id", "name", "profile"]);
    }
    await expectError(await request(null), 401, "UNAUTHENTICATED");
  });

  test("only admins edit profiles", async () => {
    for (const role of [Role.DOCTOR, Role.STAFF, Role.PATIENT]) {
      await expectError(await put(role, ids.doctor, profile), 403, "FORBIDDEN");
    }
    await expectError(await put(null, ids.doctor, profile), 401, "UNAUTHENTICATED");
  });

  test("rejects users who aren't doctors and invalid values", async () => {
    await expectError(await put(Role.ADMIN, ids.staff, profile), 404, "NOT_FOUND");
    for (const bad of [
      { yearsOfExperience: -1 },
      { yearsOfExperience: 2.5 },
      { bio: "x".repeat(1001) },
    ]) {
      const res = await put(Role.ADMIN, ids.doctor, { ...profile, ...bad });
      await expectError(res, 400, "VALIDATION_ERROR");
    }
  });

  test("a deactivated doctor isn't listed", async () => {
    await prisma.user.update({ where: { id: ids.doctor }, data: { banned: true } });
    expect(await findDoctor(Role.ADMIN)).toBeUndefined();
  });
});
