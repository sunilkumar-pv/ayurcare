import {
  AuditAction,
  PATIENT_IMPORT_COLUMNS,
  PATIENT_IMPORT_MAX_ROWS,
  type PatientImportResponse,
  type PatientImportRow,
  patientImportRowSchema,
  todayInIndia,
} from "@ayurcare/shared";
import { CsvError, parse } from "csv-parse/sync";
import { Prisma } from "../generated/prisma/client.ts";
import { AppError } from "./errors.ts";
import { patientAuditFields, patientData } from "./patients.ts";
import { normalizePhone } from "./phone.ts";
import { prisma } from "./prisma.ts";

type Message = { row: number; message: string };
type Row = { row: number; input: PatientImportRow };
type Options = { dryRun: boolean; userId: string; ipAddress: string };

const MAX_MESSAGES = 200;
const BATCH_SIZE = 1000; // one INSERT can't have more than 32,767 values
const labels = new Map<string, string>(PATIENT_IMPORT_COLUMNS.map((c) => [c.key, c.label]));
const invalidFile = (message: string) => new AppError(400, "INVALID_FILE", message);

/** Checks a CSV file of paper records and, unless it has errors or is a dry run, saves it. */
export async function importPatients(
  file: Buffer,
  { dryRun, userId, ipAddress }: Options,
): Promise<PatientImportResponse["data"]> {
  const { total, rows, errors } = readRows(file);
  const warnings: Message[] = [];
  const [year, month] = todayInIndia().split("-") as [string, string];

  try {
    return await prisma.$transaction(
      async (tx) => {
        await checkAgainstDatabase(tx, rows, errors, warnings);
        const save = !dryRun && errors.length === 0;
        if (save) await savePatients(tx, rows, { userId, ipAddress });

        const counter = await tx.idSequence.findUnique({
          where: { type_year_month: { type: "PATIENT", year: Number(year), month: Number(month) } },
        });
        const inFile = highestSerials(rows).get(`${year}-${month}`) ?? 0;
        const next = Math.max(counter?.lastSerial ?? 0, inFile) + 1;
        const byRow = (a: Message, b: Message) => a.row - b.row;
        return {
          total,
          imported: save ? rows.length : 0,
          errorCount: errors.length,
          errors: errors.sort(byRow).slice(0, MAX_MESSAGES),
          warningCount: warnings.length,
          warnings: warnings.sort(byRow).slice(0, MAX_MESSAGES),
          nextCode: `${year}-${month}-${String(next).padStart(4, "0")}`,
        };
      },
      { timeout: 60_000 },
    );
  } catch (err) {
    // A patient registered between the check and the save can take one of the IDs.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError(
        409,
        "CODE_TAKEN",
        "Patients changed during the import. Please try again.",
      );
    }
    throw err;
  }
}

function readRows(file: Buffer) {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(file);
  } catch {
    throw invalidFile('This isn\'t a UTF-8 CSV file. In Excel, save it as "CSV UTF-8".');
  }
  let records: string[][];
  try {
    records = parse(text, {
      bom: true,
      relax_column_count: true,
      record_delimiter: ["\r\n", "\n", "\r"], // a file can mix them
    });
  } catch (err) {
    if (!(err instanceof CsvError)) throw err;
    throw invalidFile(
      "This file can't be read as CSV. Check it for a missing or extra quote (\").",
    );
  }

  const [header = [], ...body] = records;
  const columns = readHeader(header);
  const rows: Row[] = [];
  const errors: Message[] = [];
  let total = 0;
  body.forEach((cells, index) => {
    // Excel often leaves empty rows at the end.
    if (cells.every((cell) => cell.trim() === "")) return;
    total++;
    const row = index + 2; // the header is row 1
    if (cells.slice(columns.length).some((cell) => cell.trim() !== "")) {
      errors.push({ row, message: "This row has more values than there are columns" });
      return;
    }
    const values = Object.fromEntries(PATIENT_IMPORT_COLUMNS.map((column) => [column.key, ""]));
    columns.forEach((key, i) => (values[key] = (cells[i] ?? "").trim()));
    const parsed = patientImportRowSchema.safeParse({
      ...values,
      gender: readGender(values.gender!),
      dateOfBirth: readDate(values.dateOfBirth!),
      consentDate: readDate(values.consentDate!),
    });
    if (parsed.success) rows.push({ row, input: parsed.data });
    else {
      for (const { path, message } of parsed.error.issues) {
        errors.push({ row, message: `${labels.get(String(path[0]))}: ${message}` });
      }
    }
  });
  if (total === 0) throw invalidFile("This file has no patients in it");
  if (total > PATIENT_IMPORT_MAX_ROWS) {
    throw invalidFile(`Import at most ${PATIENT_IMPORT_MAX_ROWS} patients at a time`);
  }
  return { total, rows, errors };
}

/** The column key for each heading. Capitals, spaces and punctuation in headings don't matter. */
function readHeader(header: string[]) {
  const simplify = (value: string) => value.toLowerCase().replace(/[^a-z]/g, "");
  const cells = [...header];
  while (cells.length > 0 && cells.at(-1)!.trim() === "") cells.pop();
  const keys = cells.map((cell) => {
    const column = PATIENT_IMPORT_COLUMNS.find((c) => simplify(c.label) === simplify(cell));
    if (!column) throw invalidFile(`Unknown column "${cell.trim().slice(0, 50)}" in the first row`);
    return column.key;
  });
  const missing = PATIENT_IMPORT_COLUMNS.filter((c) => c.required && !keys.includes(c.key));
  if (missing.length > 0) {
    throw invalidFile(`Missing columns: ${missing.map((c) => c.label).join(", ")}`);
  }
  if (new Set(keys).size < keys.length) throw invalidFile("A column appears twice");
  return keys;
}

function readGender(value: string) {
  const genders: Record<string, string> = { M: "MALE", F: "FEMALE", O: "OTHER" };
  return genders[value.toUpperCase()] ?? value.toUpperCase();
}

/**
 * DD-MM-YYYY or DD/MM/YYYY, as Excel saves dates in India, to YYYY-MM-DD. Two digits are required,
 * because one digit (6/15/1985) usually means that the month comes first.
 */
function readDate(value: string) {
  return value.replace(/^(\d{2})[-/](\d{2})[-/](\d{4})$/, "$3-$2-$1");
}

type Transaction = Pick<typeof prisma, "$executeRaw" | "patient" | "auditLog" | "idSequence">;

/** Adds errors for IDs that are already used, and warnings for people who seem to be listed twice. */
async function checkAgainstDatabase(
  tx: Transaction,
  rows: Row[],
  errors: Message[],
  warnings: Message[],
) {
  const personKey = (name: string, phone: string) =>
    `${normalizePhone(phone)} ${name.replace(/\s+/g, " ").toLowerCase()}`;
  const existing = await tx.patient.findMany({
    where: {
      // Includes deleted patients, because their IDs are never used again.
      deletedAt: undefined,
      OR: [
        { patientCode: { in: rows.map(({ input }) => input.patientCode) } },
        { phone: { in: rows.map(({ input }) => normalizePhone(input.phone)) } },
      ],
    },
    select: { patientCode: true, name: true, phone: true, deletedAt: true },
  });
  const usedCodes = new Set(existing.map((patient) => patient.patientCode));
  const people = new Map(
    existing
      .filter((patient) => !patient.deletedAt)
      .map((patient) => [personKey(patient.name, patient.phone), patient.patientCode]),
  );
  const rowOfCode = new Map<string, number>();

  for (const { row, input } of rows) {
    const { patientCode } = input;
    const firstRow = rowOfCode.get(patientCode);
    if (usedCodes.has(patientCode)) {
      errors.push({ row, message: `Patient ID: ${patientCode} is already in the system` });
    } else if (firstRow) {
      errors.push({ row, message: `Patient ID: ${patientCode} is also in row ${firstRow}` });
    } else {
      rowOfCode.set(patientCode, row);
      const key = personKey(input.name, input.phone);
      const other = people.get(key);
      if (other) {
        warnings.push({ row, message: `${other} has the same name and phone number` });
      } else people.set(key, patientCode);
    }
  }
}

/** The highest serial number for each YYYY-MM. */
function highestSerials(rows: Row[]) {
  const serials = new Map<string, number>();
  for (const { input } of rows) {
    const month = input.patientCode.slice(0, 7);
    serials.set(month, Math.max(serials.get(month) ?? 0, Number(input.patientCode.slice(8))));
  }
  return serials;
}

async function savePatients(
  tx: Transaction,
  rows: Row[],
  { userId, ipAddress }: Pick<Options, "userId" | "ipAddress">,
) {
  // New codes continue after the imported ones. This also makes registrations wait for the import.
  // Sorted, so that two imports at once can't block each other.
  for (const [yearMonth, serial] of [...highestSerials(rows)].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const [year, month] = yearMonth.split("-").map(Number);
    await tx.$executeRaw`
      INSERT INTO id_sequences (type, year, month, "lastSerial")
      VALUES ('PATIENT', ${year}::int, ${month}::int, ${serial}::int)
      ON CONFLICT (type, year, month)
      DO UPDATE SET "lastSerial" = GREATEST(id_sequences."lastSerial", EXCLUDED."lastSerial")`;
  }

  const patients = rows.map(({ input: { patientCode, consentDate, ...details } }) => ({
    ...patientData(details),
    id: crypto.randomUUID() as string,
    patientCode,
    consentGiven: consentDate !== "",
    consentAt: consentDate ? new Date(`${consentDate}T00:00:00+05:30`) : null,
    consentRecordedBy: consentDate ? userId : null,
    isLegacy: true,
    createdBy: userId,
  }));
  for (let i = 0; i < patients.length; i += BATCH_SIZE) {
    const batch = patients.slice(i, i + BATCH_SIZE);
    await tx.patient.createMany({ data: batch });
    await tx.auditLog.createMany({
      data: batch.map((patient) => ({
        userId,
        ipAddress,
        action: AuditAction.CREATE,
        entity: "patient",
        entityId: patient.id,
        changes: {
          after: {
            ...patientAuditFields({
              ...patient,
              dateOfBirth: patient.dateOfBirth ? new Date(patient.dateOfBirth) : null,
              email: patient.email ?? null,
              address: patient.address ?? null,
              emergencyContactName: patient.emergencyContactName ?? null,
              emergencyContactPhone: patient.emergencyContactPhone ?? null,
            }),
            importedFromPaper: true,
          },
        },
      })),
    });
  }
}
