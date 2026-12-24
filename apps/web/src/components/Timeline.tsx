import type { ReactNode } from "react";
import { Link } from "react-router";
import type { TimelineEntry, Visit } from "@ayurcare/shared";
import {
  attachmentCategoryLabels,
  constitutionLabels,
  doshaLevelLabels,
  therapyLabels,
} from "../lib/clinical.ts";
import { formatDate } from "../lib/format.ts";
import type { RecordAction } from "./ClinicalRecord.tsx";
import { PrescriptionTable } from "./PrescriptionTable.tsx";

const linkClass = "font-medium text-emerald-800 underline";
const dangerClass = "font-medium text-red-700 underline";

type Props = {
  entries: TimelineEntry[];
  isAdmin: boolean;
  onAction: (action: RecordAction) => void;
};

export function Timeline({ entries, isAdmin, onAction }: Props) {
  if (entries.length === 0) {
    return (
      <p className="mt-4 rounded-xl border border-stone-200 bg-white p-6 text-sm text-stone-600">
        Nothing recorded yet.
      </p>
    );
  }
  return (
    <ol className="mt-4 space-y-4">
      {entries.map((entry) => {
        const { id, title, content, actions } = describe(entry, onAction);
        return (
          <li
            key={`${entry.type}-${id}`}
            className="rounded-xl border border-stone-200 bg-white p-6"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 className="font-semibold break-words">{title}</h3>
              <time dateTime={entry.date} className="text-sm text-stone-600">
                {formatDate(entry.date)}
              </time>
            </div>
            {content}
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm">
              {actions}
              {isAdmin && (
                <Link to={`/audit-log?entityId=${id}`} className={linkClass}>
                  Activity
                </Link>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

type Description = { id: string; title: string; content: ReactNode; actions: ReactNode };

function describe(entry: TimelineEntry, onAction: Props["onAction"]): Description {
  const button = (label: string, action: RecordAction, className = linkClass) => (
    <button type="button" onClick={() => onAction(action)} className={className}>
      {label}
    </button>
  );

  switch (entry.type) {
    case "VISIT": {
      const { visit } = entry;
      return {
        id: visit.id,
        title: `Visit ${visit.visitCode}`,
        content: <VisitFacts visit={visit} />,
        actions: (
          <>
            {button("Edit", { type: "visit", visit })}
            {!visit.prescription &&
              button("Add prescription", { type: "prescription", visitId: visit.id })}
            {button("Upload file", { type: "attachment", visit })}
            {button("Delete", { type: "deleteVisit", visit }, dangerClass)}
          </>
        ),
      };
    }
    case "PRESCRIPTION": {
      const { prescription, visitCode } = entry;
      return {
        id: prescription.id,
        title: `Prescription for visit ${visitCode}`,
        content: (
          <div className="mt-3">
            <PrescriptionTable items={prescription.items} />
            {prescription.notes && <p className="mt-3 text-sm">{prescription.notes}</p>}
          </div>
        ),
        actions: (
          <>
            <Link to={`/prescriptions/${prescription.id}`} className={linkClass}>
              Print
            </Link>
            {button("Edit", {
              type: "prescription",
              visitId: prescription.visitId,
              prescription,
            })}
            {button("Delete", { type: "deletePrescription", prescription, visitCode }, dangerClass)}
          </>
        ),
      };
    }
    case "THERAPY_SESSION": {
      const { session } = entry;
      return {
        id: session.id,
        title: `Therapy: ${therapyLabels[session.therapyType]}`,
        content: (
          <Facts
            facts={[
              ["Treatment", session.treatment.title],
              ["Duration", session.durationMinutes && `${session.durationMinutes} minutes`],
              ["Notes", session.notes],
            ]}
          />
        ),
        actions: (
          <>
            {button("Edit", { type: "therapy", treatment: session.treatment, session })}
            {button("Delete", { type: "deleteTherapy", session }, dangerClass)}
          </>
        ),
      };
    }
    case "ATTACHMENT": {
      const { attachment } = entry;
      return {
        id: attachment.id,
        title: attachmentCategoryLabels[attachment.category],
        content: (
          <p className="mt-2 text-sm break-all">
            {attachment.fileName} ({formatSize(attachment.sizeBytes)})
          </p>
        ),
        actions: (
          <>
            <a
              href={`/api/v1/attachments/${attachment.id}/download`}
              download
              className={linkClass}
            >
              Download
            </a>
            {button("Delete", { type: "deleteAttachment", attachment }, dangerClass)}
          </>
        ),
      };
    }
    case "TREATMENT_STARTED":
    case "TREATMENT_COMPLETED": {
      const { treatment } = entry;
      const started = entry.type === "TREATMENT_STARTED";
      return {
        id: treatment.id,
        title: `${started ? "Started" : "Completed"} treatment: ${treatment.title}`,
        content: <p className="mt-1 text-sm text-stone-600">{treatment.doctor.name}</p>,
        // The current treatment has its own buttons at the top.
        actions:
          treatment.status === "COMPLETED" && button("Edit", { type: "treatment", treatment }),
      };
    }
  }
}

function VisitFacts({ visit }: { visit: Visit }) {
  const doshas = [
    ["Vata", visit.doshaVata],
    ["Pitta", visit.doshaPitta],
    ["Kapha", visit.doshaKapha],
  ] as const;
  const vitals = [
    visit.weightKg !== null && `${visit.weightKg} kg`,
    visit.bpSystolic !== null && `BP ${visit.bpSystolic}/${visit.bpDiastolic}`,
    visit.pulse !== null && `Pulse ${visit.pulse}`,
    visit.temperature !== null && `${visit.temperature} °F`,
  ];
  return (
    <Facts
      facts={[
        ["Doctor", visit.doctor.name],
        ["Treatment", visit.treatment?.title],
        ["Complaints", visit.complaints],
        ["Findings", visit.findings],
        ["Diagnosis", visit.diagnosis],
        ["Vitals", vitals.filter(Boolean).join(" · ")],
        ["Vikriti", visit.vikriti && constitutionLabels[visit.vikriti]],
        [
          "Doshas",
          doshas
            .flatMap(([name, level]) =>
              level ? [`${name}: ${doshaLevelLabels[level].toLowerCase()}`] : [],
            )
            .join(" · "),
        ],
        ["Nadi Pariksha", visit.nadiPariksha],
        ["Notes", visit.notes],
      ]}
    />
  );
}

/** Leaves out whatever wasn't filled in. */
function Facts({ facts }: { facts: [label: string, value: string | 0 | null | undefined][] }) {
  return (
    <dl className="mt-3 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
      {facts
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label}>
            <dt className="text-stone-600">{label}</dt>
            <dd className="mt-0.5 break-words whitespace-pre-line">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

function formatSize(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
