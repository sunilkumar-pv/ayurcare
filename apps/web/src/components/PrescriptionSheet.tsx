import { ageOn, formatDate, genderLabels, type PrescriptionDetails } from "@ayurcare/shared";
import { PrescriptionTable } from "./PrescriptionTable.tsx";

/** A prescription as it is printed. The PDF (prescription-pdf.ts in the API) shows the same. */
export function PrescriptionSheet({ prescription }: { prescription: PrescriptionDetails }) {
  const { patient, doctor, visit, items, notes } = prescription;
  const age = patient.dateOfBirth && `${ageOn(patient.dateOfBirth, visit.visitDate)} years`;
  return (
    <article className="mt-4 rounded-xl border border-stone-200 bg-white p-8 print:mt-0 print:rounded-none print:border-0 print:p-0">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-300 pb-4">
        <div>
          <img
            src="/assets/images/ayurcare-logo.svg"
            alt="AyurCare"
            width={224}
            height={56}
            className="-ml-1.5 h-14 w-auto"
          />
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
  );
}
