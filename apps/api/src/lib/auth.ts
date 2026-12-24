import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { admin } from "better-auth/plugins/admin";
import { AuditAction, newPasswordSchema, Role } from "@ayurcare/shared";
import { env } from "../env.ts";
import { CLIENT_IP_HEADER } from "../middleware/client-ip.ts";
import { writeAudit } from "./audit.ts";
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
  const { id } = returned.user;
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { mustChangePassword: false } });
    await writeAudit(tx, {
      userId: id,
      ipAddress: ctx.headers?.get(CLIENT_IP_HEADER),
      action: AuditAction.UPDATE,
      entity: "user",
      entityId: id,
      changes: { after: { password: "changed" } },
    });
  });
});

type SessionRow = { userId: string; ipAddress?: string | null };

function auditSession(action: AuditAction, { userId, ipAddress }: SessionRow) {
  return writeAudit(prisma, { userId, ipAddress, action, entity: "user", entityId: userId });
}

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
  databaseHooks: {
    session: {
      create: {
        // Better Auth shortens IPv6 addresses. Keep the full one.
        before: async (session, ctx) => ({
          data: { ...session, ipAddress: ctx?.headers?.get(CLIENT_IP_HEADER) ?? session.ipAddress },
        }),
        // Changing a password also creates a session, but that isn't a login.
        after: async (session, ctx) => {
          if (ctx?.path === "/sign-in/email") await auditSession(AuditAction.LOGIN, session);
        },
      },
      delete: {
        after: async (session, ctx) => {
          if (ctx?.path === "/sign-out") await auditSession(AuditAction.LOGOUT, session);
        },
      },
    },
  },
  rateLimit: {
    // Off in tests, which all log in from one address. tests/rate-limit.test.ts turns it on.
    enabled: env.NODE_ENV !== "test",
    storage: "database", // the counters survive a restart
    customRules: {
      // Per address. The whole hospital may share one, so the default (3 in 10 seconds) is too low.
      "/sign-in/email": { window: 60, max: 20 },
      "/change-password": { window: 60, max: 20 },
      // Called on every page load, and can't be used to guess anything.
      "/get-session": false,
    },
  },
  session: {
    expiresIn: 60 * 60 * 2, // 2 hours idle
    updateAge: 60 * 5, // activity extends the session at most every 5 minutes
    cookieCache: { enabled: false }, // always check the database, so revoking is immediate
  },
  advanced: {
    cookiePrefix: "ayurcare",
    useSecureCookies: env.NODE_ENV === "production",
    database: { generateId: "uuid" },
    ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
  },
});
