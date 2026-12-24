import { todayInIndia } from "@ayurcare/shared";
import type { SequenceType } from "../generated/prisma/client.ts";
import { AppError } from "./errors.ts";
import type { prisma } from "./prisma.ts";

const MAX_SERIAL = 9999;

/**
 * The next YYYY-MM-NNNN code, for the current month in India. Pass the transaction that saves the
 * record: the counter stays locked until it ends, and a failed save doesn't use up a number.
 */
export async function nextCode(db: Pick<typeof prisma, "$queryRaw">, type: SequenceType) {
  const [year, month] = todayInIndia().split("-") as [string, string];
  // One atomic statement, so two registrations at the same moment can't get the same number.
  const rows = await db.$queryRaw<{ lastSerial: number }[]>`
    INSERT INTO id_sequences (type, year, month, "lastSerial")
    VALUES (${type}::"SequenceType", ${Number(year)}::int, ${Number(month)}::int, 1)
    ON CONFLICT (type, year, month)
    DO UPDATE SET "lastSerial" = id_sequences."lastSerial" + 1
    RETURNING "lastSerial"`;
  const serial = rows[0]!.lastSerial;
  if (serial > MAX_SERIAL) {
    throw new AppError(409, "CODE_LIMIT_REACHED", "This month's ID numbers have run out");
  }
  return `${year}-${month}-${String(serial).padStart(4, "0")}`;
}
