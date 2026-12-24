import { Router } from "express";
import {
  paginationQuerySchema,
  Role,
  roleSchema,
  type UserListResponse,
} from "@ayurcare/shared";
import { prisma } from "../lib/prisma.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";

export const usersRouter = Router();

usersRouter.use(requireAuth, requirePasswordChanged, requireRole(Role.ADMIN));

usersRouter.get("/", async (req, res) => {
  const { page, pageSize } = paginationQuerySchema.parse(req.query);
  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      select: { id: true, name: true, email: true, role: true, banned: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.user.count(),
  ]);

  const body: UserListResponse = {
    data: users.map(({ role, banned, ...user }) => ({
      ...user,
      role: roleSchema.safeParse(role).data ?? null,
      active: !banned,
    })),
    meta: { page, pageSize, total },
  };
  res.json(body);
});
