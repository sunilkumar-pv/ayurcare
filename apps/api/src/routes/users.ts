import { APIError } from "better-auth/api";
import { type Request, Router } from "express";
import {
  AuditAction,
  type AuditChanges,
  createUserSchema,
  Role,
  roleSchema,
  updateUserRoleSchema,
  updateUserSchema,
  type UserListItem,
  userListQuerySchema,
  type UserSessionsResponse,
  type UserListResponse,
  type UserResponse,
} from "@ayurcare/shared";
import { z } from "zod";
import { Prisma } from "../generated/prisma/client.ts";
import { changedFields, writeAudit } from "../lib/audit.ts";
import { auth, DEFAULT_PASSWORD } from "../lib/auth.ts";
import { AppError } from "../lib/errors.ts";
import { prisma } from "../lib/prisma.ts";
import {
  requireAuth,
  requirePasswordChanged,
  requireRole,
  SESSION_MAX_MS,
} from "../middleware/auth.ts";
import { clientIp } from "../middleware/client-ip.ts";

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

type UserRow = Prisma.UserGetPayload<{ select: typeof userSelect }>;

const paramsSchema = z.object({ id: z.uuid() });
const notFound = () => new AppError(404, "NOT_FOUND", "User not found");
const emailTaken = () => new AppError(409, "EMAIL_TAKEN", "A user with this email already exists");

function toListItem(user: UserRow): UserListItem {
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
  const user = await prisma.$transaction(async (tx) => {
    const saved = await tx.user.update({
      where: { id },
      data: { phone: phone || null, createdBy: req.user!.id },
      select: userSelect,
    });
    const after = auditFields(saved);
    await writeAudit(tx, {
      ...auditEntry(req, id),
      action: AuditAction.CREATE,
      changes: { after },
    });
    return saved;
  });
  const body: UserResponse = { data: toListItem(user) };
  res.status(201).json(body);
});

usersRouter.get("/:id", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const user = await prisma.user.findUnique({ where: { id }, select: userSelect });
  if (!user) throw notFound();
  const body: UserResponse = { data: toListItem(user) };
  res.json(body);
});

usersRouter.patch("/:id", async (req, res) => {
  const input = updateUserSchema.parse(req.body);
  const email = input.email?.toLowerCase(); // Better Auth looks emails up in lower case
  try {
    const data = await changeUser(req, {}, (target) => ({
      name: input.name,
      email,
      emailVerified: email && email !== target.email ? false : undefined,
      phone: input.phone === undefined ? undefined : input.phone || null,
    }));
    const body: UserResponse = { data };
    res.json(body);
  } catch (err) {
    if (isEmailTaken(err)) throw emailTaken();
    throw err;
  }
});

usersRouter.patch("/:id/role", async (req, res) => {
  const { role } = updateUserRoleSchema.parse(req.body);
  const data = await changeUser(req, { restricted: true }, (target) => {
    if (target.role === Role.PATIENT) {
      throw new AppError(409, "PATIENT_ROLE", "A patient login can't be changed to another role");
    }
    return { role };
  });
  const body: UserResponse = { data };
  res.json(body);
});

usersRouter.post("/:id/deactivate", async (req, res) => {
  const data = await changeUser(req, { restricted: true }, () => ({
    banned: true,
    banReason: null,
    banExpires: null,
  }));
  const body: UserResponse = { data };
  res.json(body);
});

usersRouter.post("/:id/activate", async (req, res) => {
  const data = await changeUser(req, {}, () => ({
    banned: false,
    banReason: null,
    banExpires: null,
  }));
  const body: UserResponse = { data };
  res.json(body);
});

usersRouter.post("/:id/reset-password", async (req, res) => {
  // Restricted: resetting the system admin would leave the only admin on a well-known password.
  const password = await (await auth.$context).password.hash(DEFAULT_PASSWORD);
  const changes = { after: { password: "reset to default" } };
  const data = await changeUser(req, { restricted: true, changes }, () => ({
    mustChangePassword: true,
    accounts: { updateMany: { where: { providerId: "credential" }, data: { password } } },
  }));
  const body: UserResponse = { data };
  res.json(body);
});

usersRouter.delete("/:id", async (req, res) => {
  await changeUser(req, { restricted: true, action: AuditAction.DELETE }, () => ({
    banned: true,
    banExpires: null,
    deletedAt: new Date(),
    deletedBy: req.user!.id,
  }));
  res.status(204).end();
});

usersRouter.get("/:id/sessions", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  if (!(await prisma.user.findUnique({ where: { id }, select: { id: true } }))) throw notFound();
  const sessions = await prisma.session.findMany({
    where: {
      userId: id,
      expiresAt: { gt: new Date() },
      createdAt: { gt: new Date(Date.now() - SESSION_MAX_MS) },
    },
    // Never select the token: it would let the reader act as this user.
    select: { id: true, createdAt: true, updatedAt: true, ipAddress: true, userAgent: true },
    orderBy: { updatedAt: "desc" },
  });
  const body: UserSessionsResponse = {
    data: sessions.map(({ createdAt, updatedAt, ...session }) => ({
      ...session,
      createdAt: createdAt.toISOString(),
      lastActiveAt: updatedAt.toISOString(),
    })),
  };
  res.json(body);
});

usersRouter.delete("/:id/sessions", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  await prisma.$transaction(async (tx) => {
    if (!(await tx.user.findUnique({ where: { id }, select: { id: true } }))) throw notFound();
    const { count } = await tx.session.deleteMany({ where: { userId: id } });
    if (count === 0) return;
    const changes = { after: { sessions: "ended" } };
    await writeAudit(tx, { ...auditEntry(req, id), action: AuditAction.UPDATE, changes });
  });
  res.status(204).end();
});

type ChangeOptions = {
  /** Not allowed on the system admin, and ends the user's sessions so it applies immediately. */
  restricted?: boolean;
  action?: AuditAction;
  /** For the audit log, when the changed fields don't describe what happened. */
  changes?: AuditChanges;
};

/** Changes the user in the URL and writes it to the audit log, all in one transaction. */
async function changeUser(
  req: Request,
  { restricted = false, action = AuditAction.UPDATE, changes }: ChangeOptions,
  getData: (target: UserRow) => Prisma.UserUpdateInput,
) {
  const { id } = paramsSchema.parse(req.params);
  return prisma.$transaction(async (tx) => {
    // Lock the row, so the audit log's "before" can't be out of date.
    await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${id}::uuid FOR UPDATE`;
    const target = await tx.user.findUnique({ where: { id }, select: userSelect });
    if (!target) throw notFound();
    if (restricted && target.isSystem) {
      throw new AppError(409, "SYSTEM_USER", "This can't be done to the system admin");
    }

    const user = await tx.user.update({
      where: { id },
      data: { ...getData(target), updatedBy: req.user!.id },
      select: userSelect,
    });
    if (restricted) await tx.session.deleteMany({ where: { userId: id } });

    const before = auditFields(target);
    const logged =
      changes ??
      (action === AuditAction.DELETE ? { before } : changedFields(before, auditFields(user)));
    // Saving a form without changing anything isn't worth an entry.
    if (logged) await writeAudit(tx, { ...auditEntry(req, id), action, changes: logged });
    return toListItem(user);
  });
}

function auditEntry(req: Request, entityId: string) {
  return { userId: req.user!.id, ipAddress: clientIp(req.ip), entity: "user", entityId };
}

function auditFields(user: UserRow) {
  const { name, email, phone, role, active } = toListItem(user);
  return { name, email, phone, role, active };
}

function isEmailTaken(err: unknown) {
  if (err instanceof APIError) {
    return err.body?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL";
  }
  // Two requests at once can both pass Better Auth's check; the unique index stops the second.
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}
