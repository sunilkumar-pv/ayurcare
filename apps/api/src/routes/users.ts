import { APIError } from "better-auth/api";
import { type Request, Router } from "express";
import {
  createUserSchema,
  Role,
  roleSchema,
  updateUserRoleSchema,
  updateUserSchema,
  type UserListItem,
  userListQuerySchema,
  type UserListResponse,
  type UserResponse,
} from "@ayurcare/shared";
import { z } from "zod";
import { Prisma } from "../generated/prisma/client.ts";
import { auth, DEFAULT_PASSWORD } from "../lib/auth.ts";
import { AppError } from "../lib/errors.ts";
import { prisma } from "../lib/prisma.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";

export const usersRouter = Router();

usersRouter.use(requireAuth, requirePasswordChanged, requireRole(Role.ADMIN));

const userSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  banned: true,
  isSystem: true,
} as const;

const paramsSchema = z.object({ id: z.uuid() });
const emailTaken = () => new AppError(409, "EMAIL_TAKEN", "A user with this email already exists");

function toListItem(user: Prisma.UserGetPayload<{ select: typeof userSelect }>): UserListItem {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: roleSchema.safeParse(user.role).data ?? null,
    active: !user.banned,
    isSystem: user.isSystem,
  };
}

usersRouter.get("/", async (req, res) => {
  const { page, pageSize, role, status, q } = userListQuerySchema.parse(req.query);
  const filters: Prisma.UserWhereInput[] = [];
  if (role) filters.push({ role });
  if (status === "deactivated") filters.push({ banned: true });
  // `banned` can be null, which counts as active.
  if (status === "active") filters.push({ OR: [{ banned: false }, { banned: null }] });
  if (q) {
    const contains = { contains: q, mode: "insensitive" } as const;
    filters.push({ OR: [{ name: contains }, { email: contains }] });
  }
  const where = { AND: filters };

  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      select: userSelect,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.user.count({ where }),
  ]);

  const body: UserListResponse = {
    data: users.map(toListItem),
    meta: { page, pageSize, total },
  };
  res.json(body);
});

usersRouter.post("/", async (req, res) => {
  const { name, email, phone, role } = createUserSchema.parse(req.body);
  let id: string;
  try {
    // Called without headers, so Better Auth skips its own permission check: the guards above apply.
    const created = await auth.api.createUser({
      body: { name, email, password: DEFAULT_PASSWORD, data: { role, mustChangePassword: true } },
    });
    id = created.user.id;
  } catch (err) {
    if (isEmailTaken(err)) throw emailTaken();
    throw err;
  }

  // Better Auth doesn't know these fields, so they are set separately.
  const user = await prisma.user.update({
    where: { id },
    data: { phone: phone || null, createdBy: req.user!.id },
    select: userSelect,
  });
  const body: UserResponse = { data: toListItem(user) };
  res.status(201).json(body);
});

usersRouter.get("/:id", async (req, res) => {
  const body: UserResponse = { data: toListItem(await findTarget(req)) };
  res.json(body);
});

usersRouter.patch("/:id", async (req, res) => {
  const input = updateUserSchema.parse(req.body);
  const target = await findTarget(req);
  const email = input.email?.toLowerCase(); // Better Auth looks emails up in lower case
  try {
    const user = await prisma.user.update({
      where: { id: target.id },
      data: {
        name: input.name,
        email,
        emailVerified: email && email !== target.email ? false : undefined,
        phone: input.phone === undefined ? undefined : input.phone || null,
        updatedBy: req.user!.id,
      },
      select: userSelect,
    });
    const body: UserResponse = { data: toListItem(user) };
    res.json(body);
  } catch (err) {
    if (isEmailTaken(err)) throw emailTaken();
    throw err;
  }
});

usersRouter.patch("/:id/role", async (req, res) => {
  const { role } = updateUserRoleSchema.parse(req.body);
  const target = await findUnprotectedTarget(req);
  if (target.role === Role.PATIENT) {
    throw new AppError(409, "PATIENT_ROLE", "A patient login can't be changed to another role");
  }
  const body: UserResponse = { data: await updateAndLogOut(req, target.id, { role }) };
  res.json(body);
});

usersRouter.post("/:id/deactivate", async (req, res) => {
  const { id } = await findUnprotectedTarget(req);
  const data = { banned: true, banReason: null, banExpires: null };
  const body: UserResponse = { data: await updateAndLogOut(req, id, data) };
  res.json(body);
});

usersRouter.post("/:id/activate", async (req, res) => {
  const { id } = await findTarget(req);
  const user = await prisma.user.update({
    where: { id },
    data: { banned: false, banReason: null, banExpires: null, updatedBy: req.user!.id },
    select: userSelect,
  });
  const body: UserResponse = { data: toListItem(user) };
  res.json(body);
});

usersRouter.post("/:id/reset-password", async (req, res) => {
  // The system admin is protected: resetting it would leave the only admin on a well-known password.
  const { id } = await findUnprotectedTarget(req);
  const password = await (await auth.$context).password.hash(DEFAULT_PASSWORD);
  const user = await updateAndLogOut(req, id, {
    mustChangePassword: true,
    accounts: { updateMany: { where: { providerId: "credential" }, data: { password } } },
  });
  const body: UserResponse = { data: user };
  res.json(body);
});

usersRouter.delete("/:id", async (req, res) => {
  const { id } = await findUnprotectedTarget(req);
  await updateAndLogOut(req, id, {
    banned: true,
    banExpires: null,
    deletedAt: new Date(),
    deletedBy: req.user!.id,
  });
  res.status(204).end();
});

async function findTarget(req: Request) {
  const { id } = paramsSchema.parse(req.params);
  const user = await prisma.user.findUnique({ where: { id }, select: userSelect });
  if (!user) throw new AppError(404, "NOT_FOUND", "User not found");
  return user;
}

async function findUnprotectedTarget(req: Request) {
  const user = await findTarget(req);
  if (user.isSystem) {
    throw new AppError(409, "SYSTEM_USER", "This can't be done to the system admin");
  }
  return user;
}

/** Updates the user and ends all their sessions, so the change applies immediately. */
async function updateAndLogOut(req: Request, id: string, data: Prisma.UserUpdateInput) {
  const [user] = await prisma.$transaction([
    prisma.user.update({
      where: { id },
      data: { ...data, updatedBy: req.user!.id },
      select: userSelect,
    }),
    prisma.session.deleteMany({ where: { userId: id } }),
  ]);
  return toListItem(user);
}

function isEmailTaken(err: unknown) {
  if (err instanceof APIError) {
    return err.body?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL";
  }
  // Two requests at once can both pass Better Auth's check; the unique index stops the second.
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}
