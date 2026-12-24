import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { admin } from "better-auth/plugins/admin";
import { newPasswordSchema, Role } from "@ayurcare/shared";
import { env } from "../env.ts";
import { prisma } from "./prisma.ts";

/** For new users, who must change it at first login (mustChangePassword). */
export const DEFAULT_PASSWORD = "123456";

// Adds role and ban fields. New users get the least-privileged role unless one is given.
const adminPlugin = admin({
  defaultRole: Role.PATIENT,
  adminRoles: [Role.ADMIN],
  bannedUserMessage: "This account is deactivated. Please contact the administrator.",
});

const beforeHook = createAuthMiddleware(async (ctx) => {
  if (ctx.path !== "/change-password") return;
  const password = newPasswordSchema.safeParse(ctx.body?.newPassword);
  if (!password.success) {
    throw new APIError("BAD_REQUEST", {
      code: "WEAK_PASSWORD",
      message: password.error.issues[0]?.message,
    });
  }
});

const afterHook = createAuthMiddleware(async (ctx) => {
  if (ctx.path !== "/change-password") return;
  // Only a successful change returns a user; a failed one returns an APIError.
  const returned = ctx.context.returned as { user?: { id: string } } | undefined;
  if (!returned?.user) return;
  await prisma.user.update({
    where: { id: returned.user.id },
    data: { mustChangePassword: false },
  });
});

// Database sessions (no JWT). See Tech-Stack.md §3.2 for the reasons behind these settings.
export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.APP_ORIGIN],
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  plugins: [adminPlugin],
  // The plugin's HTTP routes would bypass our own rules (no new admins, no hard deletes).
  // Server-side auth.api.* calls still work.
  disabledPaths: Object.values(adminPlugin.endpoints).map((endpoint) => endpoint.path),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
  },
  user: {
    additionalFields: {
      // input: false means clients can read it but never set it.
      mustChangePassword: { type: "boolean", required: true, defaultValue: false, input: false },
    },
  },
  hooks: { before: beforeHook, after: afterHook },
  session: {
    expiresIn: 60 * 60 * 2, // 2 hours idle
    updateAge: 60 * 5, // activity extends the session at most every 5 minutes
    cookieCache: { enabled: false }, // always check the database, so revoking is immediate
  },
  advanced: {
    cookiePrefix: "ayurcare",
    useSecureCookies: env.NODE_ENV === "production",
    database: { generateId: "uuid" },
  },
});
