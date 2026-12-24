// Creates one default login per role for development and tests. Safe to run more than once.
import { Role } from "@ayurcare/shared";
import { env } from "../src/env.ts";
import { auth } from "../src/lib/auth.ts";
import { prisma } from "../src/lib/prisma.ts";

if (env.NODE_ENV === "production") {
  console.error("Refusing to seed default users in production.");
  process.exit(1);
}

const password = "123456";
const users = [
  { name: "Admin", email: "admin@ayurcare.local", role: Role.ADMIN },
  { name: "Doctor", email: "doctor@ayurcare.local", role: Role.DOCTOR },
  { name: "Staff", email: "staff@ayurcare.local", role: Role.STAFF },
  { name: "Patient", email: "patient@ayurcare.local", role: Role.PATIENT },
];

// Public sign-up is disabled, so write each user and its credential account directly.
const { password: hasher } = await auth.$context;

for (const user of users) {
  const id = crypto.randomUUID();
  const hash = await hasher.hash(password);
  const saved = await prisma.user.upsert({
    where: { email: user.email },
    update: { role: user.role },
    create: {
      ...user,
      id,
      mustChangePassword: true,
      accounts: { create: { providerId: "credential", accountId: id, password: hash } },
    },
    include: { accounts: { where: { providerId: "credential" } } },
  });

  // Users seeded before this flag existed: flag them if they still have the default password.
  const savedHash = saved.accounts[0]?.password;
  if (savedHash && (await hasher.verify({ hash: savedHash, password }))) {
    await prisma.user.update({ where: { id: saved.id }, data: { mustChangePassword: true } });
  }
  console.log(`${user.email} (${user.role}) is ready`);
}

await prisma.$disconnect();
