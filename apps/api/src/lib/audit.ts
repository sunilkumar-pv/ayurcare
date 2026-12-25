import { isDeepStrictEqual } from "node:util";
import type { AuditAction, AuditChanges } from "@ayurcare/shared";
import type { prisma } from "./prisma.ts";

type AuditFields = NonNullable<AuditChanges["after"]>;

type Entry = {
  /** Who did it. null for a visitor of the public website. */
  userId: string | null;
  ipAddress?: string | null;
  action: AuditAction;
  entity: string;
  entityId: string;
  /** Never include passwords or their hashes. */
  changes?: AuditChanges;
};

/** Pass the transaction that makes the change, so neither is saved without the other. */
export async function writeAudit(db: Pick<typeof prisma, "auditLog">, entry: Entry) {
  await db.auditLog.create({ data: entry });
}

/** Only the fields that differ, or undefined when nothing changed. */
export function changedFields(before: AuditFields, after: AuditFields): AuditChanges | undefined {
  const keys = Object.keys(after).filter((key) => !isDeepStrictEqual(before[key], after[key]));
  if (keys.length === 0) return undefined;
  const pick = (from: AuditFields) =>
    Object.fromEntries(keys.map((key) => [key, from[key] ?? null]));
  return { before: pick(before), after: pick(after) };
}
