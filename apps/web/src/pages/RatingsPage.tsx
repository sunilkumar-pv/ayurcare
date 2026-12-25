import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import {
  type Rating,
  ratingListResponseSchema,
  ratingResponseSchema,
  type UpdateRatingInput,
} from "@ayurcare/shared";
import { LoadError } from "../components/LoadError.tsx";
import { Pager } from "../components/Pager.tsx";
import { Stars } from "../components/Stars.tsx";
import { apiErrorMessage, apiGet, apiPatch } from "../lib/api.ts";
import { formatDay } from "../lib/format.ts";

/** The filter lives in the URL, so the dashboard can link to the ratings that need a review. */
export function RatingsPage() {
  const [params, setParams] = useSearchParams();
  const show = params.get("show") === "review" ? "review" : "all";
  const page = Math.max(1, Math.trunc(Number(params.get("page"))) || 1);
  const { data, error, isPlaceholderData, refetch } = useQuery({
    queryKey: ["ratings", show, page],
    queryFn: ({ signal }) =>
      apiGet(`/ratings?show=${show}&page=${page}`, ratingListResponseSchema, signal),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <h1 className="text-2xl font-semibold">Ratings</h1>
      <p className="mt-2 text-sm text-stone-600">
        You can hide a comment. The stars always stay and count towards the average.
      </p>
      <select
        aria-label="Show"
        value={show}
        onChange={(event) => setParams(event.target.value === "review" ? { show: "review" } : {})}
        className="mt-6 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm"
      >
        <option value="all">All ratings</option>
        <option value="review">Needs review (1–2 stars)</option>
      </select>
      {error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <p className="mt-6 text-sm text-stone-600">Loading…</p>
      ) : (
        <>
          <p className="mt-4 text-sm">
            {data.summary.average === null ? (
              "No ratings yet."
            ) : (
              <>
                Average <strong>{data.summary.average.toFixed(1)}</strong> out of 5 from{" "}
                {data.summary.count} {data.summary.count === 1 ? "rating" : "ratings"} ·{" "}
                {data.summary.needsReview} to review
              </>
            )}
          </p>
          <ul className="mt-4 divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white text-sm">
            {data.data.length === 0 && (
              <li className="px-5 py-6 text-center text-stone-600">Nothing to show.</li>
            )}
            {data.data.map((rating) => (
              <RatingRow key={rating.id} rating={rating} />
            ))}
          </ul>
          <Pager
            meta={data.meta}
            page={page}
            noun={["rating", "ratings"]}
            busy={isPlaceholderData}
            onChange={(next) =>
              setParams({ ...(show === "review" && { show }), page: String(next) })
            }
          />
        </>
      )}
    </>
  );
}

function RatingRow({ rating }: { rating: Rating }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { patient, comment, isCommentHidden, needsReview } = rating;

  async function update(input: UpdateRatingInput) {
    setBusy(true);
    setError(undefined);
    try {
      await apiPatch(`/ratings/${rating.id}`, input, ratingResponseSchema);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["ratings"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
    } catch (err) {
      setError(apiErrorMessage(err));
    }
    setBusy(false);
  }

  const action = (label: string, input: UpdateRatingInput) => (
    <button
      type="button"
      disabled={busy}
      onClick={() => void update(input)}
      className="font-medium text-emerald-800 underline disabled:opacity-60"
    >
      {label}
    </button>
  );

  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Stars value={rating.stars} />
        <span className="text-stone-600">{formatDay(rating.createdAt)}</span>
        {needsReview && <span className="font-medium text-amber-800">Needs review</span>}
        {isCommentHidden && <span className="font-medium text-stone-600">Comment hidden</span>}
      </div>
      {comment && (
        <p
          className={`mt-2 break-words whitespace-pre-line ${isCommentHidden ? "text-stone-500" : ""}`}
        >
          {comment}
        </p>
      )}
      <p className="mt-2 text-stone-600">
        <Link to={`/patients/${patient.id}`} className="font-medium text-emerald-800 underline">
          {patient.name}
        </Link>{" "}
        ({patient.patientCode}) · {rating.treatmentTitle} · {rating.doctorName}
      </p>
      <div className="mt-2 flex flex-wrap gap-4 empty:hidden">
        {needsReview && action("Mark as reviewed", {})}
        {comment &&
          action(isCommentHidden ? "Show comment" : "Hide comment", {
            isCommentHidden: !isCommentHidden,
          })}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-red-700">
          {error}
        </p>
      )}
    </li>
  );
}
