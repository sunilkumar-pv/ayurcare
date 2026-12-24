import { APIError } from "better-auth/api";
import { Router } from "express";
import {
  createUserSchema,
  paginationQuerySchema,
  Role,
  roleSchema,
  type UserListItem,
  type UserListResponse,
  type UserResponse,
} from "@ayurcare/shared";
import { Prisma } from "../generated/prisma/client.ts";
import { auth, DEFAULT_PASSWORD } from "../lib/auth.ts";
import { AppError } from "../lib/errors.ts";
import { prisma } from "../lib/prisma.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";

export const usersRouter = Router();

usersRouter.use(requireAuth, requirePasswordChanged, requireRole(Role.ADMIN));

const userSelect = { id: true, name: true, email: true, role: true, banned: true } as const;

function toListItem(user: Prisma.UserGetPayload<{ select: typeof userSelect }>): UserListItem {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: roleSchema.safeParse(user.role).data ?? null,
    active: !user.banned,
  };
}

usersRouter.get("/", async (req, res) => {
  const { page, pageSize } = paginationQuerySchema.parse(req.query);
  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      select: userSelect,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.user.count(),
  ]);

  const body: UserListResponse = {
    data: users.map(toListItem),
    meta: { page, pageSize, total },
  };
  res.json(body);
});

usersRouter.post("/", async (req, res) => {
  const { name, email, role } = createUserSchema.parse(req.body);
  let id: string;
  try {
    // Called without headers, so Better Auth skips its own permission check: the guards above apply.
    const created = await auth.api.createUser({
      body: { name, email, password: DEFAULT_PASSWORD, data: { role, mustChangePassword: true } },
    });
    id = created.user.id;
  } catch (err) {
    if (isEmailTaken(err)) {
      throw new AppError(409, "EMAIL_TAKEN", "A user with this email already exists");
    }
    throw err;
  }

  const user = await prisma.user.findUniqueOrThrow({ where: { id }, select: userSelect });
  const body: UserResponse = { data: toListItem(user) };
  res.status(201).json(body);
});

function isEmailTaken(err: unknown) {
  if (err instanceof APIError) {
    return err.body?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL";
  }
  // Two requests at once can both pass Better Auth's check; the unique constraint stops the second.
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}
