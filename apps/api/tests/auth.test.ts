import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createApp } from "../src/app.ts";
import { env } from "../src/env.ts";
import { auth } from "../src/lib/auth.ts";
import { prisma } from "../src/lib/prisma.ts";

const email = `auth-${crypto.randomUUID()}@test.local`;
const password = "correct-horse-1";

let server: Server;
let baseUrl: string;

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return fetch(`${baseUrl}/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: env.APP_ORIGIN, ...headers },
    body: JSON.stringify(body),
  });
}

async function signIn() {
  const res = await post("/sign-in/email", { email, password });
  expect(res.status).toBe(200);
  const setCookie = res.headers.get("set-cookie") ?? "";
  return { setCookie, cookie: setCookie.split(";")[0] ?? "" };
}

async function getSession(cookie: string) {
  const res = await fetch(`${baseUrl}/api/auth/get-session`, { headers: { cookie } });
  return (await res.json()) as { user: { email: string } } | null;
}

beforeAll(async () => {
  const id = crypto.randomUUID();
  const hash = await (await auth.$context).password.hash(password);
  await prisma.user.create({
    data: {
      id,
      name: "Auth Test",
      email,
      accounts: { create: { providerId: "credential", accountId: id, password: hash } },
    },
  });
  server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await prisma.user.deleteMany({ where: { email } });
});

describe("auth", () => {
  test("sign-in stores a 2-hour session in the database and sets an HttpOnly cookie", async () => {
    const { setCookie, cookie } = await signIn();
    expect(cookie).toStartWith("ayurcare.session_token=");
    expect(setCookie).toContain("HttpOnly");

    const session = await prisma.session.findFirstOrThrow({ where: { user: { email } } });
    const hours = (session.expiresAt.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeCloseTo(2, 1);
    expect((await getSession(cookie))?.user.email).toBe(email);
  });

  test("deleting the session row logs the user out immediately", async () => {
    const { cookie } = await signIn();
    await prisma.session.deleteMany({ where: { user: { email } } });
    expect(await getSession(cookie)).toBeNull();
  });

  test("sign-out deletes the session row", async () => {
    await prisma.session.deleteMany({ where: { user: { email } } });
    const { cookie } = await signIn();
    expect((await post("/sign-out", {}, { cookie })).status).toBe(200);
    expect(await prisma.session.count({ where: { user: { email } } })).toBe(0);
    expect(await getSession(cookie)).toBeNull();
  });

  test("a wrong password and an unknown email get the same 401", async () => {
    const wrong = await post("/sign-in/email", { email, password: "wrong-password" });
    const unknown = await post("/sign-in/email", { email: "nobody@test.local", password });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  test("public sign-up is disabled", async () => {
    const newEmail = `new-${email}`;
    const res = await post("/sign-up/email", { name: "New", email: newEmail, password });
    expect(res.status).toBe(400);
    expect(await prisma.user.count({ where: { email: newEmail } })).toBe(0);
  });
});
