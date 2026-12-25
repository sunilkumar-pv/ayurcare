import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { prescriptionDetailsResponseSchema } from "@ayurcare/shared";
import { LoadError } from "../components/LoadError.tsx";
import { PrescriptionSheet } from "../components/PrescriptionSheet.tsx";
import { apiGet } from "../lib/api.ts";

/** A patient's own prescription, read-only. */
export function MyPrescriptionPage() {
  const { id = "" } = useParams();
  const path = `/portal/prescriptions/${encodeURIComponent(id)}`;
  const { data, error, refetch } = useQuery({
    queryKey: ["my-prescription", id],
    queryFn: ({ signal }) => apiGet(path, prescriptionDetailsResponseSchema, signal),
    // Every request is logged as a view, so don't send them by just switching tabs.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />;
  if (!data) return <p className="text-sm text-stone-600">Loading…</p>;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to="/dashboard" className="text-sm font-medium text-emerald-800 hover:underline">
          ← Your prescriptions
        </Link>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium hover:bg-stone-100"
          >
            Print
          </button>
          <a
            href={`/api/v1${path}/pdf`}
            download
            className="rounded-md bg-emerald-800 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900"
          >
            Download PDF
          </a>
        </div>
      </div>
      <PrescriptionSheet prescription={data.data} />
    </>
  );
}
