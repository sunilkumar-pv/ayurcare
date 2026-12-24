import { type ChangeEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  PATIENT_IMPORT_COLUMNS,
  PATIENT_IMPORT_MAX_BYTES,
  type PatientImportResponse,
  patientImportResponseSchema,
} from "@ayurcare/shared";
import { apiErrorMessage, apiPostCsv } from "../lib/api.ts";

type Result = PatientImportResponse["data"];

const quote = (value: string) => (/[",]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
const csvLine = (values: string[]) => `${values.map(quote).join(",")}\r\n`;
// The byte order mark makes Excel read and save the file as UTF-8.
const templateUrl = `data:text/csv;charset=utf-8,${encodeURIComponent(
  "\uFEFF" +
    csvLine(PATIENT_IMPORT_COLUMNS.map((column) => column.label)) +
    csvLine(PATIENT_IMPORT_COLUMNS.map((column) => column.example)),
)}`;

const patients = (count: number) => `${count} ${count === 1 ? "patient" : "patients"}`;

export function ImportPatientsPage() {
  const navigate = useNavigate();
  // The contents are kept, so what is imported is exactly what was checked.
  const [checked, setChecked] = useState<{ file: ArrayBuffer; result: Result }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function check(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setChecked(undefined);
    setError("");
    if (file.size > PATIENT_IMPORT_MAX_BYTES) return setError("Choose a file of at most 5 MB.");
    setBusy(true);
    try {
      const contents = await file.arrayBuffer();
      const path = "/patients/import?dryRun=true";
      const { data } = await apiPostCsv(path, contents, patientImportResponseSchema);
      setChecked({ file: contents, result: data });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
      input.value = ""; // so the corrected file can be chosen again under the same name
    }
  }

  async function runImport(file: ArrayBuffer) {
    setBusy(true);
    setError("");
    try {
      const { data } = await apiPostCsv("/patients/import", file, patientImportResponseSchema);
      if (data.errorCount > 0) return setChecked({ file, result: data });
      const message = `Imported ${patients(data.imported)}.`;
      void navigate("/patients", { state: { message } });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const result = checked?.result;
  return (
    <>
      <Link to="/patients" className="text-sm font-medium text-emerald-800 hover:underline">
        ← All patients
      </Link>
      <h1 className="mt-3 text-2xl font-semibold">Import paper records</h1>
      <div className="mt-6 space-y-3 rounded-xl border border-stone-200 bg-white p-6 text-sm">
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Download the{" "}
            <a
              href={templateUrl}
              download="patients-template.csv"
              className="font-medium text-emerald-800 underline"
            >
              template
            </a>
            , open it in Excel and replace the sample row with your patients.
          </li>
          <li>
            Fill in{" "}
            {PATIENT_IMPORT_COLUMNS.filter((column) => column.required)
              .map((column) => column.label)
              .join(", ")}{" "}
            for everyone. The other columns can be empty.
          </li>
          <li>Write dates with the day first, as DD-MM-YYYY. Gender is Male, Female or Other.</li>
          <li>
            Leave the consent date empty if the patient hasn't agreed to their data being stored
            yet.
          </li>
          <li>Save it as “CSV UTF-8” and choose it here. Nothing is saved until you confirm.</li>
        </ol>
        <label className="block pt-2 font-medium">
          CSV file
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            onChange={(event) => void check(event)}
            className="mt-1 block w-full font-normal file:mr-3 file:rounded-md file:border file:border-solid file:border-stone-300 file:bg-white file:px-3 file:py-1.5 file:font-medium"
          />
        </label>
      </div>
      <p role="status" className="mt-4 text-sm text-stone-600 empty:hidden">
        {busy && "Please wait…"}
      </p>
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error}
        </p>
      )}
      {checked && result && (
        <section className="mt-6 space-y-4 text-sm">
          <h2 className="text-lg font-semibold">
            {result.errorCount > 0
              ? "Fix these problems and choose the file again"
              : `${patients(result.total)} ready to import`}
          </h2>
          <Messages title="Problems" count={result.errorCount} messages={result.errors} />
          <Messages
            title="Possible duplicates (these don't stop the import)"
            count={result.warningCount}
            messages={result.warnings}
          />
          {result.errorCount === 0 && (
            <>
              <p>
                The next new patient this month will get the ID <strong>{result.nextCode}</strong>.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runImport(checked.file)}
                className="rounded-md bg-emerald-800 px-4 py-2 font-medium text-white hover:bg-emerald-900 disabled:opacity-60"
              >
                Import {patients(result.total)}
              </button>
            </>
          )}
        </section>
      )}
    </>
  );
}

type MessagesProps = { title: string; count: number; messages: Result["errors"] };

function Messages({ title, count, messages }: MessagesProps) {
  if (count === 0) return null;
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-4">
      <h3 className="font-medium">
        {title}: {count}
      </h3>
      <ul className="mt-2 space-y-1">
        {messages.map(({ row, message }, index) => (
          <li key={index}>
            <span className="font-medium">Row {row}</span> – {message}
          </li>
        ))}
      </ul>
      {count > messages.length && (
        <p className="mt-2 text-stone-600">Only the first {messages.length} are shown.</p>
      )}
    </div>
  );
}
