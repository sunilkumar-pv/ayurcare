import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { userListResponseSchema } from "@ayurcare/shared";
import { ApiRequestError, apiGet } from "../lib/api.ts";

const PAGE_SIZE = 20;
const pagerClass =
  "rounded-md border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-100 disabled:opacity-60";

export function UsersPage() {
  const [page, setPage] = useState(1);
  const { data, error, isPlaceholderData, refetch } = useQuery({
    queryKey: ["users", page],
    queryFn: ({ signal }) =>
      apiGet(`/users?page=${page}&pageSize=${PAGE_SIZE}`, userListResponseSchema, signal),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <h1 className="text-2xl font-semibold">Users</h1>
      {error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <p className="mt-6 text-sm text-stone-600">Loading…</p>
      ) : (
        <>
          <div className="mt-6 overflow-x-auto rounded-xl border border-stone-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 text-stone-600">
                <tr>
                  {["Name", "Email", "Role", "Status"].map((heading) => (
                    <th key={heading} scope="col" className="px-4 py-3 font-medium">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {data.data.map((user) => (
                  <tr key={user.id}>
                    <td className="px-4 py-3 font-medium">{user.name}</td>
                    <td className="px-4 py-3">{user.email}</td>
                    <td className="px-4 py-3 capitalize">{user.role ?? "None"}</td>
                    <td className={`px-4 py-3 ${user.active ? "text-emerald-800" : "text-red-700"}`}>
                      {user.active ? "Active" : "Deactivated"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager
            page={page}
            pageCount={Math.max(1, Math.ceil(data.meta.total / PAGE_SIZE))}
            total={data.meta.total}
            busy={isPlaceholderData}
            onChange={setPage}
          />
        </>
      )}
    </>
  );
}

function Pager(props: {
  page: number;
  pageCount: number;
  total: number;
  busy: boolean;
  onChange: (page: number) => void;
}) {
  const { page, pageCount, total, busy, onChange } = props;
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-stone-600">
      <span>
        {total} {total === 1 ? "user" : "users"}
      </span>
      {(pageCount > 1 || page > 1) && (
        <div className="flex items-center gap-3">
          <button
            type="button"
            className={pagerClass}
            disabled={busy || page <= 1}
            onClick={() => onChange(page - 1)}
          >
            Previous
          </button>
          <span>
            Page {page} of {pageCount}
          </span>
          <button
            type="button"
            className={pagerClass}
            disabled={busy || page >= pageCount}
            onClick={() => onChange(page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

function LoadError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const linkClass = "font-medium text-emerald-800 underline";
  if (error instanceof ApiRequestError && error.code === "PASSWORD_CHANGE_REQUIRED") {
    return (
      <p role="alert" className="mt-6 text-sm">
        You need to change your default password before you can see users.{" "}
        <Link to="/change-password" className={linkClass}>
          Change password
        </Link>
      </p>
    );
  }
  return (
    <p role="alert" className="mt-6 text-sm text-red-700">
      {error instanceof ApiRequestError ? error.message : "Unable to load users."}{" "}
      <button type="button" onClick={onRetry} className={linkClass}>
        Try again
      </button>
    </p>
  );
}
