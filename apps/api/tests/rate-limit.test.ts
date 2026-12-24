import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import { env } from "../src/env.ts";
import { prisma } from "../src/lib/prisma.ts";

// The limit is off in tests, so this starts a separate server in production mode, which also trusts
// X-Forwarded-For from this machine. The addresses are random, so runs don't affect each other.
const octet = () => 1 + Math.floor(Math.random() * 254);
const prefix = `10.${octet()}.${octet()}`; // 10.x is a trusted proxy range, so it isn't used as a client
const client = (n: number) => `203.0.${octet()}.${n}`;
const port = 20_000 + Math.floor(Math.random() * 20_000);
const baseUrl = `http://localhost:${port}`;
const used: string[] = [];

const server = Bun.spawn(["bun", "src/server.ts"], {
  cwd: path.resolve(import.meta.dir, ".."),
  env: {
    ...process.env,
    NODE_ENV: "production",
    DATABASE_URL: env.DATABASE_URL,
    BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: baseUrl,
    APP_ORIGIN: baseUrl,
    PORT: String(port),
    LOG_LEVEL: "silent",
  },
  stdout: "ignore",
  stderr: "ignore",
});

function attempt(ip: string) {
  return fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: baseUrl,
      "x-forwarded-for": `${ip}, ${prefix}.1`,
      "x-client-ip": "198.51.100.1", // forged: must be ignored
    },
    body: JSON.stringify({ email: "nobody@test.local", password: "wrong-password" }),
  });
}

beforeAll(async () => {
  for (let i = 0; i < 50; i++) {
    const res = await fetch(`${baseUrl}/api/v1/health`).catch(() => null);
    if (res?.ok) return;
    await Bun.sleep(100);
  }
  throw new Error("The server didn't start");
}, 10_000);

afterAll(async () => {
  server.kill();
  await server.exited;
  await prisma.rateLimit.deleteMany({
    where: { OR: used.map((ip) => ({ key: { startsWith: `${ip}|` } })) },
  });
});

test("blocks an address after 20 login attempts in a minute, but not other addresses", async () => {
  const [first, second] = [client(1), client(2)];
  used.push(first, second);
  const results = await Promise.all(Array.from({ length: 25 }, () => attempt(first)));
  const statuses = results.map((res) => res.status);
  expect(statuses.filter((status) => status === 401)).toHaveLength(20);
  expect(statuses.filter((status) => status === 429)).toHaveLength(5);
  expect((await attempt(second)).status).toBe(401);
  expect(await prisma.rateLimit.count({ where: { key: `${first}|/sign-in/email` } })).toBe(1);
}, 20_000);
