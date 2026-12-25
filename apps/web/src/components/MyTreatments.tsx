import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type MyTreatment, myTreatmentListResponseSchema } from "@ayurcare/shared";
import { apiGet } from "../lib/api.ts";
import { formatDate } from "../lib/format.ts";
import { cardClass } from "../lib/styles.ts";
import { LoadError } from "./LoadError.tsx";
import { RatingDialog } from "./RatingDialog.tsx";
import { Stars } from "./Stars.tsx";

const queryKey = ["my-treatments"];

/** The patient's completed treatments, to rate them. Shows nothing when there are none. */
export function MyTreatments() {
  const queryClient = useQueryClient();
  const [rating, setRating] = useState<MyTreatment>();
  const [message, setMessage] = useState("");
  const { data, error, refetch } = useQuery({
    queryKey,
    queryFn: ({ signal }) => apiGet("/portal/treatments", myTreatmentListResponseSchema, signal),
  });
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />;
  if (!data || data.data.length === 0) return null;

  return (
    <section aria-labelledby="my-treatments" className="mt-8">
      <h2 id="my-treatments" className="text-lg font-semibold text-emerald-900">
        Completed treatments
      </h2>
      <p role="status" className="mt-2 text-sm text-emerald-800 empty:hidden">
        {message}
      </p>
      <ul className={`mt-3 divide-y divide-stone-100 overflow-hidden text-sm ${cardClass}`}>
        {data.data.map((treatment) => (
          <li
            key={treatment.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-4"
          >
            <div className="min-w-0">
              <p className="font-medium">{treatment.doctorName}</p>
              <p className="text-stone-600">
                {formatDate(treatment.startDate)}
                {treatment.endDate && ` – ${formatDate(treatment.endDate)}`}
              </p>
              {treatment.rating?.comment && (
                <p className="mt-1 break-words whitespace-pre-line">{treatment.rating.comment}</p>
              )}
            </div>
            {treatment.rating ? (
              <Stars value={treatment.rating.stars} />
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMessage("");
                  setRating(treatment);
                }}
                className="rounded-md border border-stone-300 px-3 py-1.5 font-medium hover:bg-stone-100"
              >
                Rate this treatment
              </button>
            )}
          </li>
        ))}
      </ul>
      {rating && (
        <RatingDialog
          treatment={rating}
          onClose={() => setRating(undefined)}
          onSaved={() => {
            setRating(undefined);
            setMessage("Thank you for your rating.");
            void queryClient.invalidateQueries({ queryKey });
          }}
        />
      )}
    </section>
  );
}
