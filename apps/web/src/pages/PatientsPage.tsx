import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { patientListResponseSchema, Role } from "@ayurcare/shared";
import { LoadError } from "../components/LoadError.tsx";
import { Pager } from "../components/Pager.tsx";
import { PatientDialog } from "../components/PatientDialog.tsx";
import { apiGet } from "../lib/api.ts";
import { authClient } from "../lib/auth-client.ts";

const PAGE_SIZE = 20;

export function PatientsPage() {
  const navigate = useNavigate();
  const { data: session } = authClient.useSession();
  const canRegister = session?.user.role === Role.ADMIN || session?.user.role === Role.STAFF;
  // Set after deleting a patient or importing a file.
  const { message } = (useLocation().state ?? {}) as { message?: string };
  const [page, setPage] = useState(1);
  // Not kept in the URL, so patients' names don't end up in the browser history.
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [registering, setRegistering] = useState(false);

  // Search once typing pauses, not on every key.
  useEffect(() => {
    if (search === q) return;
    const timer = setTimeout(() => {
      setQ(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, q]);

  const { data, error, isPlaceholderData, refetch } = useQuery({
    queryKey: ["patients", page, q],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (q) query.set("q", q);
      return apiGet(`/patients?${query}`, patientListResponseSchema, signal);
    },
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Patients</h1>
        <div className="flex flex-wrap justify-end gap-3">
          {session?.user.role === Role.ADMIN && (
            <Link
              to="/patients/import"
              className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium hover:bg-stone-100"
            >
              Import
            </Link>
          )}
          {canRegister && (
            <button
              type="button"
              onClick={() => setRegistering(true)}
              className="rounded-md bg-emerald-800 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900"
            >
              Register patient
            </button>
          )}
        </div>
      </div>
      <input
        type="search"
        aria-label="Search by name, patient ID, phone or email"
        placeholder="Search by name, patient ID, phone or email"
        maxLength={100}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        className="mt-6 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm sm:w-96"
      />
      <p role="status" className="mt-4 text-sm text-emerald-800 empty:hidden">
        {message}
      </p>
      {registering && (
        <PatientDialog
          onClose={() => setRegistering(false)}
          onSaved={(patient) => void navigate(`/patients/${patient.id}`)}
        />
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
                  {["Patient ID", "Name", "Phone", "Email"].map((heading) => (
                    <th key={heading} scope="col" className="px-4 py-3 font-medium">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {data.data.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-stone-600">
                      No patients found.
                    </td>
                  </tr>
                )}
                {data.data.map((patient) => (
                  <tr key={patient.id}>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                      {patient.patientCode}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        to={`/patients/${patient.id}`}
                        className="font-medium text-emerald-800 hover:underline"
                      >
                        {patient.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{patient.phone}</td>
                    <td className="px-4 py-3">{patient.email ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager
            meta={data.meta}
            page={page}
            noun={["patient", "patients"]}
            busy={isPlaceholderData}
            onChange={setPage}
          />
        </>
      )}
    </>
  );
}
