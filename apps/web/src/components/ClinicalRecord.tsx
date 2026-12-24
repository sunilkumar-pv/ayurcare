import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  type Attachment,
  type Baseline,
  baselineResponseSchema,
  type Prescription,
  type TherapySession,
  timelineResponseSchema,
  type Treatment,
  treatmentResponseSchema,
  type Visit,
} from "@ayurcare/shared";
import { apiDelete, apiGet, apiPatch } from "../lib/api.ts";
import { constitutionLabels, therapyLabels } from "../lib/clinical.ts";
import { formatDate } from "../lib/format.ts";
import { AttachmentDialog } from "./AttachmentDialog.tsx";
import { BaselineDialog } from "./BaselineDialog.tsx";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { LoadError } from "./LoadError.tsx";
import { Pager } from "./Pager.tsx";
import { PrescriptionDialog } from "./PrescriptionDialog.tsx";
import { TherapySessionDialog } from "./TherapySessionDialog.tsx";
import { Timeline } from "./Timeline.tsx";
import { TreatmentDialog } from "./TreatmentDialog.tsx";
import { VisitDialog } from "./VisitDialog.tsx";

const PAGE_SIZE = 20;
const buttonClass =
  "rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-stone-100";
const cardClass = "mt-4 rounded-xl border border-stone-200 bg-white p-6";
// Every request is logged as a view of this patient, so don't send them by just switching tabs.
const viewOptions = { refetchOnWindowFocus: false, refetchOnReconnect: false } as const;

/** What the timeline can ask for. The record's own buttons open the others. */
export type RecordAction =
  | { type: "visit"; visit?: Visit }
  | { type: "prescription"; visitId: string; prescription?: Prescription }
  | { type: "therapy"; treatment: { id: string; title: string }; session?: TherapySession }
  | { type: "attachment"; visit?: Visit }
  | { type: "treatment"; treatment?: Treatment }
  | { type: "complete"; treatment: Treatment }
  | { type: "deleteVisit"; visit: Visit }
  | { type: "deletePrescription"; prescription: Prescription; visitCode: string }
  | { type: "deleteTherapy"; session: TherapySession }
  | { type: "deleteAttachment"; attachment: Attachment };

/** The part of the patient page that only admins and doctors see. */
export function ClinicalRecord({ patientId, isAdmin }: { patientId: string; isAdmin: boolean }) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [action, setAction] = useState<RecordAction>();
  const [message, setMessage] = useState("");

  const timelineKey = ["timeline", patientId];
  const { data, error, isPlaceholderData, refetch } = useQuery({
    queryKey: [...timelineKey, page],
    queryFn: ({ signal }) =>
      apiGet(
        `/patients/${patientId}/timeline?page=${page}&pageSize=${PAGE_SIZE}`,
        timelineResponseSchema,
        signal,
      ),
    placeholderData: keepPreviousData,
    ...viewOptions,
  });

  function open(next: RecordAction) {
    setMessage("");
    setAction(next);
  }

  function finish(text: string) {
    setAction(undefined);
    setMessage(text);
    void queryClient.invalidateQueries({ queryKey: timelineKey });
  }

  const activeTreatment = data?.activeTreatment ?? null;
  return (
    <>
      <BaselineSection patientId={patientId} />
      <section className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Treatment and visits</h2>
          {data && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => open({ type: "visit" })} className={buttonClass}>
                Record visit
              </button>
              <button
                type="button"
                onClick={() => open({ type: "attachment" })}
                className={buttonClass}
              >
                Upload file
              </button>
              {!activeTreatment && (
                <button
                  type="button"
                  onClick={() => open({ type: "treatment" })}
                  className={buttonClass}
                >
                  Start treatment
                </button>
              )}
            </div>
          )}
        </div>
        <p role="status" className="mt-4 text-sm text-emerald-800 empty:hidden">
          {message}
        </p>
        {error ? (
          <LoadError error={error} onRetry={() => void refetch()} />
        ) : !data ? (
          <p className="mt-4 text-sm text-stone-600">Loading…</p>
        ) : (
          <>
            {activeTreatment && <ActiveTreatment treatment={activeTreatment} onAction={open} />}
            <Timeline entries={data.data} isAdmin={isAdmin} onAction={open} />
            {data.meta.total > 0 && (
              <Pager
                meta={data.meta}
                page={page}
                noun={["entry", "entries"]}
                busy={isPlaceholderData}
                onChange={setPage}
              />
            )}
          </>
        )}
      </section>
      {action && (
        <ActionDialog
          action={action}
          patientId={patientId}
          activeTreatment={activeTreatment}
          onClose={() => setAction(undefined)}
          onDone={finish}
        />
      )}
    </>
  );
}

function ActiveTreatment({
  treatment,
  onAction,
}: {
  treatment: Treatment;
  onAction: (action: RecordAction) => void;
}) {
  return (
    <div className="mt-4 flex flex-wrap items-start justify-between gap-4 rounded-xl border border-emerald-300 bg-emerald-50 p-6">
      <div>
        <p className="text-sm font-medium text-emerald-800">Current treatment</p>
        <h3 className="mt-1 text-lg font-semibold break-words">{treatment.title}</h3>
        <p className="mt-1 text-sm text-stone-600">
          Since {formatDate(treatment.startDate)} · {treatment.doctor.name}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onAction({ type: "therapy", treatment })}
          className={buttonClass}
        >
          Add therapy session
        </button>
        <button
          type="button"
          onClick={() => onAction({ type: "treatment", treatment })}
          className={buttonClass}
        >
          Edit
        </button>
        <button
          type="button"
          onClick={() => onAction({ type: "complete", treatment })}
          className={buttonClass}
        >
          Mark completed
        </button>
      </div>
    </div>
  );
}

type ActionDialogProps = {
  action: RecordAction;
  patientId: string;
  activeTreatment: Treatment | null;
  onClose: () => void;
  /** Closes the dialog, shows the message and reloads the timeline. */
  onDone: (message: string) => void;
};

function ActionDialog({ action, patientId, activeTreatment, onClose, onDone }: ActionDialogProps) {
  const remove = (path: string, message: string) => async () => {
    await apiDelete(path);
    onDone(message);
  };

  switch (action.type) {
    case "visit":
      return (
        <VisitDialog
          patientId={patientId}
          activeTreatment={activeTreatment}
          visit={action.visit}
          onClose={onClose}
          onSaved={() => onDone("Saved the visit.")}
        />
      );
    case "prescription":
      return (
        <PrescriptionDialog
          visitId={action.visitId}
          prescription={action.prescription}
          onClose={onClose}
          onSaved={() => onDone("Saved the prescription.")}
        />
      );
    case "therapy":
      return (
        <TherapySessionDialog
          treatment={action.treatment}
          session={action.session}
          onClose={onClose}
          onSaved={() => onDone("Saved the therapy session.")}
        />
      );
    case "attachment":
      return (
        <AttachmentDialog
          patientId={patientId}
          visit={action.visit}
          onClose={onClose}
          onSaved={() => onDone("Uploaded the file.")}
        />
      );
    case "treatment":
      return (
        <TreatmentDialog
          patientId={patientId}
          treatment={action.treatment}
          onClose={onClose}
          onSaved={() => onDone("Saved the treatment.")}
        />
      );
    case "complete":
      return (
        <ConfirmDialog
          title="Complete treatment"
          label="Mark completed"
          onClose={onClose}
          onConfirm={async () => {
            const path = `/treatments/${action.treatment.id}`;
            await apiPatch(path, { status: "COMPLETED" }, treatmentResponseSchema);
            onDone("Completed the treatment.");
          }}
        >
          <strong>{action.treatment.title}</strong> ends today. It can't be made active again, but
          its end date can be changed later.
        </ConfirmDialog>
      );
    case "deleteVisit": {
      const { id, visitCode, prescription } = action.visit;
      return (
        <ConfirmDialog
          title="Delete visit"
          label="Delete"
          danger
          onClose={onClose}
          onConfirm={remove(`/visits/${id}`, `Deleted visit ${visitCode}.`)}
        >
          Visit <strong>{visitCode}</strong>
          {prescription && " and its prescription"} will disappear from the timeline. This can't be
          undone here.
        </ConfirmDialog>
      );
    }
    case "deletePrescription":
      return (
        <ConfirmDialog
          title="Delete prescription"
          label="Delete"
          danger
          onClose={onClose}
          onConfirm={remove(
            `/prescriptions/${action.prescription.id}`,
            "Deleted the prescription.",
          )}
        >
          The prescription of visit <strong>{action.visitCode}</strong> will disappear from the
          timeline. This can't be undone here.
        </ConfirmDialog>
      );
    case "deleteTherapy": {
      const { id, therapyType, sessionDate } = action.session;
      return (
        <ConfirmDialog
          title="Delete therapy session"
          label="Delete"
          danger
          onClose={onClose}
          onConfirm={remove(`/therapy-sessions/${id}`, "Deleted the therapy session.")}
        >
          <strong>{therapyLabels[therapyType]}</strong> on {formatDate(sessionDate)} will disappear
          from the timeline. This can't be undone here.
        </ConfirmDialog>
      );
    }
    case "deleteAttachment":
      return (
        <ConfirmDialog
          title="Delete file"
          label="Delete"
          danger
          onClose={onClose}
          onConfirm={remove(`/attachments/${action.attachment.id}`, "Deleted the file.")}
        >
          <strong className="break-all">{action.attachment.fileName}</strong> will disappear from
          the timeline. This can't be undone here.
        </ConfirmDialog>
      );
  }
}

function BaselineSection({ patientId }: { patientId: string }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const queryKey = ["baseline", patientId];
  const { data, error, refetch } = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      apiGet(`/patients/${patientId}/baseline`, baselineResponseSchema, signal),
    ...viewOptions,
  });

  return (
    <section className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Baseline</h2>
        {data && (
          <button type="button" onClick={() => setEditing(true)} className={buttonClass}>
            {data.data ? "Edit baseline" : "Fill in baseline"}
          </button>
        )}
      </div>
      {error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <p className="mt-4 text-sm text-stone-600">Loading…</p>
      ) : data.data ? (
        <BaselineFacts baseline={data.data} />
      ) : (
        <p className={`${cardClass} text-sm text-stone-600`}>Not filled in yet.</p>
      )}
      {editing && data && (
        <BaselineDialog
          patientId={patientId}
          baseline={data.data}
          onClose={() => setEditing(false)}
          onSaved={(response) => {
            queryClient.setQueryData(queryKey, response);
            setEditing(false);
          }}
        />
      )}
    </section>
  );
}

function BaselineFacts({ baseline }: { baseline: Baseline }) {
  const { heightCm, weightKg, prakriti } = baseline;
  const facts: [label: string, value: string | null][] = [
    ["Height", heightCm && `${heightCm} cm`],
    ["Weight", weightKg && `${weightKg} kg`],
    ["BMI", heightCm && weightKg && (weightKg / (heightCm / 100) ** 2).toFixed(1)],
    ["Blood group", baseline.bloodGroup],
    ["Prakriti", prakriti && constitutionLabels[prakriti]],
    ["Allergies", baseline.allergies],
    ["Medical history", baseline.medicalHistory],
    ["Family history", baseline.familyHistory],
    ["Lifestyle", baseline.lifestyle],
    ["Diet", baseline.diet],
  ].map(([label, value]) => [label as string, value ? String(value) : null]);
  return (
    <dl className={`${cardClass} grid gap-x-8 gap-y-5 sm:grid-cols-2`}>
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-stone-600">{label}</dt>
          <dd className="mt-0.5 break-words whitespace-pre-line">{value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
