import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "../env.ts";
import { PrismaClient } from "../generated/prisma/client.ts";

type Where = { where?: object };

/** Skips soft-deleted rows, unless the query has its own top-level `deletedAt` condition. */
function notDeleted<A extends Where>(args: A): A {
  return { ...args, where: { deletedAt: null, ...args.where } };
}

// The single shared Prisma client for the whole API. Reads skip soft-deleted users, so Better Auth
// can't log them in either. Relations loaded with `include` or `select` are not filtered.
export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
}).$extends({
  name: "soft-delete",
  query: {
    user: {
      findFirst: ({ args, query }) => query(notDeleted(args)),
      findFirstOrThrow: ({ args, query }) => query(notDeleted(args)),
      findUnique: ({ args, query }) => query(notDeleted(args)),
      findUniqueOrThrow: ({ args, query }) => query(notDeleted(args)),
      findMany: ({ args, query }) => query(notDeleted(args)),
      count: ({ args, query }) => query(notDeleted(args)),
    },
  },
});
