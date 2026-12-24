import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { prescriptionDetailsResponseSchema } from "@ayurcare/shared";
import { LoadError } from "../components/LoadError.tsx";
import { PrescriptionTable } from "../components/PrescriptionTable.tsx";
import { apiGet } from "../lib/api.ts";
import { ageOn, formatDate, genderLabels } from "../lib/format.ts";

/** A prescription as it is printed. The browser's print dialog can also save it as a PDF. */
export function PrescriptionPage() {
  const { id = "" } = useParams();
  const { data, error, refetch } = useQuery({
    queryKey: ["prescription", id],
    queryFn: ({ signal }) =>
      apiGet(`/prescriptions/${encodeURIComponent(id)}`, prescriptionDetailsResponseSchema, signal),
    // Every request is logged as a view, so don't send them by just switching tabs.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />;
  if (!data) return <p className="text-sm text-stone-600">Loading…</p>;

  const { patient, doctor, visit, items, notes } = data.data;
  const age = patient.dateOfBirth && `${ageOn(patient.dateOfBirth, visit.visitDate)} years`;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          to={`/patients/${patient.id}`}
          className="text-sm font-medium text-emerald-800 hover:underline"
        >
          ← {patient.name}
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-md bg-emerald-800 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900"
        >
          Print
        </button>
      </div>
      <article className="mt-4 rounded-xl border border-stone-200 bg-white p-8 print:mt-0 print:rounded-none print:border-0 print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-300 pb-4">
          <div>
            <p className="text-2xl font-semibold text-emerald-800">AyurCare</p>
            <h1 className="mt-1 font-medium">Prescription</h1>
          </div>
          <div className="text-right text-sm">
            <p className="font-medium">{doctor.name}</p>
            {doctor.qualification && <p>{doctor.qualification}</p>}
            {doctor.registrationNo && <p>Reg. no. {doctor.registrationNo}</p>}
          </div>
        </header>
        <div className="mt-4 flex flex-wrap justify-between gap-4 text-sm">
          <div>
            <p className="font-medium">{patient.name}</p>
            <p>{[genderLabels[patient.gender], age].filter(Boolean).join(", ")}</p>
            <p>Patient ID {patient.patientCode}</p>
          </div>
          <div className="text-right">
            <p>{formatDate(visit.visitDate)}</p>
            <p>Visit {visit.visitCode}</p>
          </div>
        </div>
        <div className="mt-6">
          <PrescriptionTable items={items} />
        </div>
        {notes && <p className="mt-6 text-sm whitespace-pre-line">{notes}</p>}
        <p className="mt-20 ml-auto w-56 border-t border-stone-400 pt-2 text-center text-sm">
          {doctor.name}
        </p>
      </article>
    </>
  );
}
