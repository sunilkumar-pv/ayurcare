import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { type Enquiry, enquiryListResponseSchema, enquiryResponseSchema } from "@ayurcare/shared";
import { LoadError } from "../components/LoadError.tsx";
import { Pager } from "../components/Pager.tsx";
import { apiErrorMessage, apiGet, apiPatch } from "../lib/api.ts";
import { formatTime } from "../lib/format.ts";

/** Messages from the website's contact form. The filter lives in the URL, for the dashboard. */
export function EnquiriesPage() {
  const [params, setParams] = useSearchParams();
  const show = params.get("show") === "unread" ? "unread" : "all";
  const page = Math.max(1, Math.trunc(Number(params.get("page"))) || 1);
  const { data, error, isPlaceholderData, refetch } = useQuery({
    queryKey: ["enquiries", show, page],
    queryFn: ({ signal }) =>
      apiGet(`/enquiries?show=${show}&page=${page}`, enquiryListResponseSchema, signal),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <h1 className="text-2xl font-semibold">Enquiries</h1>
      <p className="mt-2 text-sm text-stone-600">
        Messages sent through the website&apos;s contact form.
      </p>
      <select
        aria-label="Show"
        value={show}
        onChange={(event) => setParams(event.target.value === "unread" ? { show: "unread" } : {})}
        className="mt-6 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm"
      >
        <option value="all">All enquiries</option>
        <option value="unread">Unread</option>
      </select>
      {error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <p className="mt-6 text-sm text-stone-600">Loading…</p>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white text-sm">
            {data.data.length === 0 && (
              <li className="px-5 py-6 text-center text-stone-600">Nothing to show.</li>
            )}
            {data.data.map((enquiry) => (
              <EnquiryRow key={enquiry.id} enquiry={enquiry} />
            ))}
          </ul>
          <Pager
            meta={data.meta}
            page={page}
            noun={["enquiry", "enquiries"]}
            busy={isPlaceholderData}
            onChange={(next) =>
              setParams({ ...(show === "unread" && { show }), page: String(next) })
            }
          />
        </>
      )}
    </>
  );
}

const linkClass = "font-medium text-emerald-800 underline";

function EnquiryRow({ enquiry }: { enquiry: Enquiry }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { id, name, phone, email, message, isRead, createdAt } = enquiry;

  async function toggleRead() {
    setBusy(true);
    setError(undefined);
    try {
      await apiPatch(`/enquiries/${id}`, { isRead: !isRead }, enquiryResponseSchema);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["enquiries"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
    } catch (err) {
      setError(apiErrorMessage(err));
    }
    setBusy(false);
  }

  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">{name}</span>
        <span className="text-stone-600">{formatTime(createdAt)}</span>
        {!isRead && <span className="font-medium text-amber-800">Unread</span>}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4">
        {phone && (
          <a href={`tel:${phone}`} className={linkClass}>
            {phone}
          </a>
        )}
        {email && (
          <a href={`mailto:${email}`} className={linkClass}>
            {email}
          </a>
        )}
      </div>
      <p className="mt-2 break-words whitespace-pre-line">{message}</p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void toggleRead()}
        className={`mt-2 disabled:opacity-60 ${linkClass}`}
      >
        {isRead ? "Mark as unread" : "Mark as read"}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-red-700">
          {error}
        </p>
      )}
    </li>
  );
}
