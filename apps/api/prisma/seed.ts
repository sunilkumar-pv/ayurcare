// Creates one default login per role for development and tests. Safe to run more than once.
import { Role } from "@ayurcare/shared";
import { env } from "../src/env.ts";
import { auth, DEFAULT_PASSWORD as password } from "../src/lib/auth.ts";
import { createDefaultSchedule } from "../src/lib/calendar.ts";
import { nextCode } from "../src/lib/id-sequence.ts";
import { prisma } from "../src/lib/prisma.ts";

if (env.NODE_ENV === "production") {
  console.error("Refusing to seed default users in production.");
  process.exit(1);
}

const users = [
  { name: "Admin", email: "admin@ayurcare.local", role: Role.ADMIN, isSystem: true },
  { name: "Doctor", email: "doctor@ayurcare.local", role: Role.DOCTOR, isSystem: false },
  { name: "Staff", email: "staff@ayurcare.local", role: Role.STAFF, isSystem: false },
  { name: "Patient", email: "patient@ayurcare.local", role: Role.PATIENT, isSystem: false },
];

// Public sign-up is disabled, so write each user and its credential account directly.
const { password: hasher } = await auth.$context;

for (const user of users) {
  const id = crypto.randomUUID();
  const hash = await hasher.hash(password);
  // Seed users may keep the default password. Real users must change it at first login.
  await prisma.user.upsert({
    where: { email: user.email },
    update: { role: user.role, isSystem: user.isSystem, mustChangePassword: false },
    create: {
      ...user,
      id,
      mustChangePassword: false,
      accounts: { create: { providerId: "credential", accountId: id, password: hash } },
    },
  });
  console.log(`${user.email} (${user.role}) is ready`);
}

const { id: userId } = await prisma.user.findFirstOrThrow({
  where: { email: "doctor@ayurcare.local" },
});
await prisma.doctorProfile.upsert({
  where: { userId },
  update: {},
  create: {
    userId,
    qualification: "BAMS, MD (Ayurveda)",
    specialization: "Panchakarma",
    registrationNo: "SAMPLE-0001",
    yearsOfExperience: 10,
    bio: "Sample profile for development.",
  },
});

await createDefaultSchedule(prisma, userId, null);

const patientLogin = await prisma.user.findFirstOrThrow({
  where: { email: "patient@ayurcare.local" },
});
await prisma.$transaction(async (tx) => {
  // `deletedAt: undefined` includes deleted patients, which still hold the login.
  const where = { userId: patientLogin.id, deletedAt: undefined };
  if (await tx.patient.findFirst({ where })) return;
  await tx.patient.create({
    data: {
      patientCode: await nextCode(tx, "PATIENT"),
      name: "Sample Patient",
      dateOfBirth: new Date("1985-06-15"),
      gender: "FEMALE",
      phone: "9000000001",
      email: "patient@ayurcare.local",
      address: "Sample address",
      consentGiven: true,
      consentAt: new Date(),
      userId: patientLogin.id,
    },
  });
});

await prisma.$disconnect();
