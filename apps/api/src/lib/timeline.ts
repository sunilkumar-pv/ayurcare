import type { TimelineEntry } from "@ayurcare/shared";
import { Prisma } from "../generated/prisma/client.ts";
import {
  attachmentSelect,
  prescriptionSelect,
  therapySessionSelect,
  toAttachment,
  toTherapySession,
  toTreatment,
  toVisit,
  treatmentSelect,
  visitSelect,
} from "./clinical.ts";
import type { prisma } from "./prisma.ts";

type Db = Pick<
  typeof prisma,
  "$queryRaw" | "visit" | "prescription" | "therapySession" | "attachment" | "treatment"
>;
type Row = { type: TimelineEntry["type"]; id: string; date: string };

/** One page of everything recorded about a patient, newest first. */
export async function readTimeline(
  db: Db,
  patientId: string,
  { page, pageSize }: { page: number; pageSize: number },
) {
  const events = eventsSql(patientId);
  // `at` orders the events of one day. The type comes next because a visit and its prescription
  // are saved at the same moment.
  const rows = await db.$queryRaw<Row[]>`
    SELECT type, id, date::text AS date FROM (${events}) AS events
    ORDER BY events.date DESC, at DESC, type DESC, id
    LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
  const counts = await db.$queryRaw<{ total: number }[]>`
    SELECT count(*)::int AS total FROM (${events}) AS events`;

  const idsOf = (...types: Row["type"][]) => ({
    id: { in: rows.filter((row) => types.includes(row.type)).map((row) => row.id) },
  });
  const visits = byId(await db.visit.findMany({ where: idsOf("VISIT"), select: visitSelect }));
  const prescriptions = byId(
    await db.prescription.findMany({
      where: idsOf("PRESCRIPTION"),
      select: { ...prescriptionSelect, visit: { select: { visitCode: true } } },
    }),
  );
  const sessions = byId(
    await db.therapySession.findMany({
      where: idsOf("THERAPY_SESSION"),
      select: therapySessionSelect,
    }),
  );
  const attachments = byId(
    await db.attachment.findMany({ where: idsOf("ATTACHMENT"), select: attachmentSelect }),
  );
  const treatments = byId(
    await db.treatment.findMany({
      where: idsOf("TREATMENT_STARTED", "TREATMENT_COMPLETED"),
      select: treatmentSelect,
    }),
  );

  const entries = rows.map(({ type, id, date }): TimelineEntry | undefined => {
    switch (type) {
      case "VISIT": {
        const visit = visits.get(id);
        return visit && { type, date, visit: toVisit(visit) };
      }
      case "PRESCRIPTION": {
        const found = prescriptions.get(id);
        if (!found) return undefined;
        const { visit, ...prescription } = found;
        return { type, date, visitCode: visit.visitCode, prescription };
      }
      case "THERAPY_SESSION": {
        const session = sessions.get(id);
        return session && { type, date, session: toTherapySession(session) };
      }
      case "ATTACHMENT": {
        const attachment = attachments.get(id);
        return attachment && { type, date, attachment: toAttachment(attachment) };
      }
      case "TREATMENT_STARTED":
      case "TREATMENT_COMPLETED": {
        const treatment = treatments.get(id);
        return treatment && { type, date, treatment: toTreatment(treatment) };
      }
    }
  });
  return {
    // A record deleted since the first query is missing.
    entries: entries.filter((entry) => entry !== undefined),
    total: counts[0]!.total,
  };
}

function byId<T extends { id: string }>(rows: T[]) {
  return new Map(rows.map((row) => [row.id, row]));
}

/** Raw SQL, so it must skip deleted rows itself. */
function eventsSql(patientId: string) {
  return Prisma.sql`
    SELECT 'VISIT' AS type, id, "visitDate" AS date, "createdAt" AS at
    FROM visits WHERE "patientId" = ${patientId}::uuid AND "deletedAt" IS NULL
    UNION ALL
    SELECT 'PRESCRIPTION', p.id, v."visitDate", p."createdAt"
    FROM prescriptions p JOIN visits v ON v.id = p."visitId"
    WHERE v."patientId" = ${patientId}::uuid AND p."deletedAt" IS NULL AND v."deletedAt" IS NULL
    UNION ALL
    SELECT 'THERAPY_SESSION', s.id, s."sessionDate", s."createdAt"
    FROM therapy_sessions s JOIN treatments t ON t.id = s."treatmentId"
    WHERE t."patientId" = ${patientId}::uuid AND s."deletedAt" IS NULL AND t."deletedAt" IS NULL
    UNION ALL
    SELECT 'ATTACHMENT', id, ("createdAt" + interval '5 hours 30 minutes')::date, "createdAt"
    FROM attachments WHERE "patientId" = ${patientId}::uuid AND "deletedAt" IS NULL
    UNION ALL
    SELECT 'TREATMENT_STARTED', id, "startDate", "createdAt"
    FROM treatments WHERE "patientId" = ${patientId}::uuid AND "deletedAt" IS NULL
    UNION ALL
    SELECT 'TREATMENT_COMPLETED', id, "endDate", "updatedAt"
    FROM treatments
    WHERE "patientId" = ${patientId}::uuid AND "deletedAt" IS NULL AND "endDate" IS NOT NULL`;
}
