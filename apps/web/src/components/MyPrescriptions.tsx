import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { myPrescriptionListResponseSchema } from "@ayurcare/shared";
import { apiGet } from "../lib/api.ts";
import { formatDate } from "../lib/format.ts";
import { cardClass } from "../lib/styles.ts";
import { LoadError } from "./LoadError.tsx";
import { Pager } from "./Pager.tsx";

/** The patient's home page. */
export function MyPrescriptions() {
  const [page, setPage] = useState(1);
  const { data, error, isPlaceholderData, refetch } = useQuery({
    queryKey: ["my-prescriptions", page],
    queryFn: ({ signal }) =>
      apiGet(`/portal/prescriptions?page=${page}`, myPrescriptionListResponseSchema, signal),
    placeholderData: keepPreviousData,
  });
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />;
  if (!data) return <p className="mt-6 text-sm text-stone-600">Loading…</p>;

  return (
    <section aria-labelledby="my-prescriptions" className="mt-6">
      <h2 id="my-prescriptions" className="text-lg font-semibold text-emerald-900">
        Your prescriptions
      </h2>
      {data.meta.total === 0 ? (
        <p className="mt-3 text-sm text-stone-600">You have no prescriptions yet.</p>
      ) : (
        <>
          <ul className={`mt-3 divide-y divide-stone-100 overflow-hidden ${cardClass}`}>
            {data.data.map(({ id, visitDate, doctorName, medicineCount }) => (
              <li key={id}>
                <Link
                  to={`/my-prescriptions/${id}`}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-4 text-sm hover:bg-emerald-50"
                >
                  <span className="font-medium text-emerald-800">{formatDate(visitDate)}</span>
                  <span className="text-stone-600">
                    {doctorName} · {medicineCount} {medicineCount === 1 ? "medicine" : "medicines"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Pager
            meta={data.meta}
            page={page}
            noun={["prescription", "prescriptions"]}
            busy={isPlaceholderData}
            onChange={setPage}
          />
        </>
      )}
    </section>
  );
}
