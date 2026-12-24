import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { AuditAction, type AuditLog, auditLogListResponseSchema } from "@ayurcare/shared";
import { LoadError } from "../components/LoadError.tsx";
import { Pager } from "../components/Pager.tsx";
import { apiGet } from "../lib/api.ts";
import { formatTime } from "../lib/format.ts";

const PAGE_SIZE = 20;
const FILTERS = ["userId", "entityId", "action", "from", "to"] as const;
const filterClass = "rounded-md border border-stone-300 bg-white px-3 py-2 text-sm";

const actionLabels: Record<AuditAction, string> = {
  LOGIN: "Signed in",
  LOGOUT: "Signed out",
  VIEW: "Viewed",
  CREATE: "Created",
  UPDATE: "Changed",
  DELETE: "Deleted",
};

/** The filters live in the URL, so other pages can link to a filtered log. */
export function AuditLogPage() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Math.trunc(Number(params.get("page"))) || 1);
  const userId = params.get("userId");
  const entityId = params.get("entityId");

  function change(name: string, value: string) {
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (name !== "page") next.delete("page");
      if (value) next.set(name, value);
      else next.delete(name);
      return next;
    });
  }

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  for (const name of FILTERS) {
    const value = params.get(name);
    if (value) query.set(name, value);
  }
  const { data, error, isPlaceholderData, refetch } = useQuery({
    queryKey: ["audit-logs", query.toString()],
    queryFn: ({ signal }) => apiGet(`/audit-logs?${query}`, auditLogListResponseSchema, signal),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <h1 className="text-2xl font-semibold">Audit log</h1>
      <div className="mt-6 flex flex-wrap items-center gap-3 text-sm">
        <select
          aria-label="Action"
          value={params.get("action") ?? ""}
          onChange={(event) => change("action", event.target.value)}
          className={filterClass}
        >
          <option value="">All actions</option>
          {Object.values(AuditAction).map((action) => (
            <option key={action} value={action}>
              {actionLabels[action]}
            </option>
          ))}
        </select>
        {(["from", "to"] as const).map((name) => (
          <label key={name} className="flex items-center gap-2 capitalize">
            {name}
            <input
              type="date"
              value={params.get(name) ?? ""}
              onChange={(event) => change(name, event.target.value)}
              className={filterClass}
            />
          </label>
        ))}
      </div>
      {userId && (
        <p className="mt-4 text-sm">
          Showing only what{" "}
          <strong>{(!isPlaceholderData && data?.data[0]?.user?.name) || "this user"}</strong> did.{" "}
          <button
            type="button"
            onClick={() => change("userId", "")}
            className="font-medium text-emerald-800 underline"
          >
            Show everyone
          </button>
        </p>
      )}
      {entityId && (
        <p className="mt-4 text-sm">
          Showing only what was done to{" "}
          <strong>{(!isPlaceholderData && data?.data[0]?.entityName) || "this record"}</strong>.{" "}
          <button
            type="button"
            onClick={() => change("entityId", "")}
            className="font-medium text-emerald-800 underline"
          >
            Show everything
          </button>
        </p>
      )}
      {error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <p className="mt-6 text-sm text-stone-600">Loading…</p>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto rounded-xl border border-stone-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 text-stone-600">
                <tr>
                  {["Time", "Who", "Action", "Details", "IP address"].map((heading) => (
                    <th key={heading} scope="col" className="px-4 py-3 font-medium">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {data.data.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-stone-600">
                      Nothing found.
                    </td>
                  </tr>
                )}
                {data.data.map((log) => (
                  <Row key={log.id} log={log} />
                ))}
              </tbody>
            </table>
          </div>
          <Pager
            meta={data.meta}
            page={page}
            noun={["entry", "entries"]}
            busy={isPlaceholderData}
            onChange={(next) => change("page", String(next))}
          />
        </>
      )}
    </>
  );
}

function Row({ log }: { log: AuditLog }) {
  const isSession = log.action === AuditAction.LOGIN || log.action === AuditAction.LOGOUT;
  return (
    <tr className="align-top">
      <td className="px-4 py-3 whitespace-nowrap">{formatTime(log.createdAt)}</td>
      <td className="px-4 py-3">
        <div className="font-medium">{log.user?.name ?? "Unknown"}</div>
        <div className="text-stone-600">{log.user?.email}</div>
      </td>
      <td className="px-4 py-3 whitespace-nowrap">{actionLabels[log.action]}</td>
      <td className="px-4 py-3">
        {!isSession && (
          <div>
            <span className="capitalize">{log.entity.replaceAll("_", " ")}</span>{" "}
            <span className="font-medium">{log.entityName ?? log.entityId}</span>
          </div>
        )}
        <Changes changes={log.changes} />
      </td>
      <td className="px-4 py-3 whitespace-nowrap text-stone-600">{log.ipAddress || "—"}</td>
    </tr>
  );
}

function Changes({ changes }: { changes: AuditLog["changes"] }) {
  const { before, after } = changes ?? {};
  const fields = Object.keys({ ...before, ...after });
  if (fields.length === 0) return null;
  return (
    <ul className="text-stone-600">
      {fields.map((field) => (
        <li key={field}>
          <span className="capitalize">
            {field.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)}
          </span>
          : {before && show(before[field])}
          {before && after && " → "}
          {after && show(after[field])}
        </li>
      ))}
    </ul>
  );
}

function show(value: unknown) {
  if (value === null || value === undefined || value === "") return "none";
  if (typeof value === "boolean") return value ? "yes" : "no";
  return typeof value === "string" ? value : JSON.stringify(value);
}
