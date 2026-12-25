import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { prescriptionDetailsResponseSchema } from "@ayurcare/shared";
import { LoadError } from "../components/LoadError.tsx";
import { PrescriptionSheet } from "../components/PrescriptionSheet.tsx";
import { apiGet } from "../lib/api.ts";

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

  const { patient } = data.data;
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
      <PrescriptionSheet prescription={data.data} />
    </>
  );
}
