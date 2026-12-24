import { APIError } from "better-auth/api";
import type { Role } from "@ayurcare/shared";
import { Prisma } from "../generated/prisma/client.ts";
import { auth, DEFAULT_PASSWORD } from "./auth.ts";
import { AppError } from "./errors.ts";

export const emailTaken = () =>
  new AppError(409, "EMAIL_TAKEN", "A user with this email already exists");

export function isEmailTaken(err: unknown) {
  if (err instanceof APIError) {
    return err.body?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL";
  }
  // Two requests at once can both pass Better Auth's check; the unique index stops the second.
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

/** Creates a user with the default password and returns their id. The caller checks permissions. */
export async function createLogin(user: { name: string; email: string; role: Role }) {
  const { role, ...rest } = user;
  try {
    // Called without headers, so Better Auth skips its own permission check.
    const created = await auth.api.createUser({
      body: { ...rest, password: DEFAULT_PASSWORD, data: { role, mustChangePassword: true } },
    });
    return created.user.id;
  } catch (err) {
    if (isEmailTaken(err)) throw emailTaken();
    throw err;
  }
}
