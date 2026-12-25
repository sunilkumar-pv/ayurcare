import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "../env.ts";
import { PrismaClient } from "../generated/prisma/client.ts";

type Where = { where?: object };

/** Skips soft-deleted rows, unless the query has its own top-level `deletedAt` condition. */
function notDeleted<A extends Where>(args: A): A {
  return { ...args, where: { deletedAt: null, ...args.where } };
}

type Read = <A extends Where, R>(params: { args: A; query: (args: A) => R }) => R;
const read: Read = ({ args, query }) => query(notDeleted(args));
const skipDeleted = {
  findFirst: read,
  findFirstOrThrow: read,
  findUnique: read,
  findUniqueOrThrow: read,
  findMany: read,
  count: read,
};

// The single shared Prisma client for the whole API. Reads skip soft-deleted rows, so Better Auth
// can't log deleted users in either. Relations loaded with `include` or `select` are not filtered.
export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
}).$extends({
  name: "soft-delete",
  query: {
    user: skipDeleted,
    patient: skipDeleted,
    patientBaseline: skipDeleted,
    treatment: skipDeleted,
    visit: skipDeleted,
    therapySession: skipDeleted,
    prescription: skipDeleted,
    prescriptionItem: skipDeleted,
    attachment: skipDeleted,
    doctorSchedule: skipDeleted,
    holiday: skipDeleted,
    doctorLeave: skipDeleted,
    appointment: skipDeleted,
    rating: skipDeleted,
    enquiry: skipDeleted,
  },
});
