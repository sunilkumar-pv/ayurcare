import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  type Patient,
  type PatientResponse,
  patientResponseSchema,
  Role,
  todayInIndia,
} from "@ayurcare/shared";
import { ConfirmDialog } from "../components/ConfirmDialog.tsx";
import { LoadError } from "../components/LoadError.tsx";
import { PatientDialog } from "../components/PatientDialog.tsx";
import { PatientLoginDialog } from "../components/PatientLoginDialog.tsx";
import { apiDelete, apiGet, apiPost } from "../lib/api.ts";
import { authClient } from "../lib/auth-client.ts";
import { formatDate, formatDay, formatTime } from "../lib/format.ts";

const buttonClass =
  "rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-stone-100";

/** Remounts for another patient, so messages and dialogs don't carry over. */
export function PatientPage() {
  const { id = "" } = useParams();
  return <PatientDetails key={id} id={id} />;
}

function PatientDetails({ id }: { id: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const isAdmin = session?.user.role === Role.ADMIN;
  const isAdminOrStaff = isAdmin || session?.user.role === Role.STAFF;
  const [dialog, setDialog] = useState<"edit" | "consent" | "login" | "delete">();
  const [message, setMessage] = useState("");

  const queryKey = ["patient", id];
  const { data, error, refetch } = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      apiGet(`/patients/${encodeURIComponent(id)}`, patientResponseSchema, signal),
    // Every request is logged as a view of this patient, so don't send them by just switching tabs.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  function open(next: typeof dialog) {
    setMessage("");
    setDialog(next);
  }
  const close = () => setDialog(undefined);

  function finish(patient: Patient, text: string) {
    queryClient.setQueryData<PatientResponse>(queryKey, { data: patient });
    setMessage(text);
    close();
  }

  const back = (
    <Link to="/patients" className="text-sm font-medium text-emerald-800 hover:underline">
      ← All patients
    </Link>
  );
  if (error) {
    return (
      <>
        {back}
        <LoadError error={error} onRetry={() => void refetch()} />
      </>
    );
  }
  if (!data) return <p className="text-sm text-stone-600">Loading…</p>;

  const patient = data.data;
  return (
    <>
      {back}
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold break-words">{patient.name}</h1>
          <p className="mt-1 text-stone-600 tabular-nums">{patient.patientCode}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdminOrStaff && !patient.consentGiven && (
            <button type="button" onClick={() => open("consent")} className={buttonClass}>
              Record consent
            </button>
          )}
          {isAdminOrStaff && !patient.hasLogin && (
            <button type="button" onClick={() => open("login")} className={buttonClass}>
              Create login
            </button>
          )}
          {isAdmin && (
            <>
              <button type="button" onClick={() => open("edit")} className={buttonClass}>
                Edit
              </button>
              <Link to={`/audit-log?entityId=${patient.id}`} className={buttonClass}>
                Activity
              </Link>
              <button
                type="button"
                onClick={() => open("delete")}
                className={`${buttonClass} text-red-700`}
              >
                Delete
              </button>
            </>
          )}
        </div>
      </div>
      <p role="status" className="mt-4 text-sm text-emerald-800 empty:hidden">
        {message}
      </p>
      {dialog === "edit" && (
        <PatientDialog
          patient={patient}
          onClose={close}
          onSaved={(saved) => finish(saved, "Saved the changes.")}
        />
      )}
      {dialog === "consent" && (
        <ConfirmDialog
          title="Record consent"
          label="Record consent"
          onClose={close}
          onConfirm={async () => {
            const path = `/patients/${patient.id}/consent`;
            const saved = await apiPost(path, {}, patientResponseSchema);
            finish(saved.data, "Recorded the consent.");
          }}
        >
          Confirm that <strong>{patient.name}</strong> ({patient.patientCode}) agrees to the
          hospital storing their health data. It is recorded with today's date.
        </ConfirmDialog>
      )}
      {dialog === "login" && (
        <PatientLoginDialog
          patient={patient}
          onClose={close}
          onSaved={(saved, email) => finish(saved, `Created a login for ${email}.`)}
        />
      )}
      {dialog === "delete" && (
        <ConfirmDialog
          title="Delete patient"
          label="Delete"
          danger
          onClose={close}
          onConfirm={async () => {
            await apiDelete(`/patients/${patient.id}`);
            const text = `Deleted ${patient.name} (${patient.patientCode}).`;
            void navigate("/patients", { replace: true, state: { message: text } });
          }}
        >
          <strong>{patient.name}</strong> ({patient.patientCode}) disappears from the patient list
          {patient.hasLogin && " and can no longer sign in"}. This can't be undone here.
        </ConfirmDialog>
      )}
      <Facts patient={patient} />
    </>
  );
}

const genderLabels = { MALE: "Male", FEMALE: "Female", OTHER: "Other" };

function Facts({ patient }: { patient: Patient }) {
  const { details } = patient;
  const emergency = [patient.emergencyContactName, patient.emergencyContactPhone].filter(Boolean);
  const facts: [label: string, value: string | null][] = [
    ["Phone", patient.phone],
    ["Email", patient.email],
    ["Address", patient.address],
    ["Emergency contact", emergency.join(", ")],
    ["Login", patient.hasLogin ? "Yes" : "No"],
    [
      "Consent given",
      details?.consentAt
        ? formatDay(details.consentAt)
        : patient.consentGiven
          ? "Yes"
          : "Not recorded",
    ],
  ];
  // Staff don't get these.
  if (details) {
    const { dateOfBirth, gender, isLegacy, createdAt } = details;
    facts.unshift(
      ["Date of birth", dateOfBirth && `${formatDate(dateOfBirth)} (age ${ageOn(dateOfBirth)})`],
      ["Gender", genderLabels[gender]],
    );
    facts.push([isLegacy ? "Imported from paper records" : "Registered", formatTime(createdAt)]);
  }
  return (
    <dl className="mt-6 grid gap-x-8 gap-y-5 rounded-xl border border-stone-200 bg-white p-6 sm:grid-cols-2">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-stone-600">{label}</dt>
          <dd className="mt-0.5 break-words whitespace-pre-line">{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Age in whole years. Dates are YYYY-MM-DD, so month and day can be compared as text. */
function ageOn(dateOfBirth: string, today = todayInIndia()) {
  const years = Number(today.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  return today.slice(5) < dateOfBirth.slice(5) ? years - 1 : years;
}
