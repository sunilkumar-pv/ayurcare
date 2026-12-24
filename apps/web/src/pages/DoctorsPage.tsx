import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { type Doctor, doctorListResponseSchema, Role } from "@ayurcare/shared";
import { DoctorProfileDialog } from "../components/DoctorProfileDialog.tsx";
import { LoadError } from "../components/LoadError.tsx";
import { Pager } from "../components/Pager.tsx";
import { apiGet } from "../lib/api.ts";
import { authClient } from "../lib/auth-client.ts";

const PAGE_SIZE = 20;

export function DoctorsPage() {
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const canEdit = session?.user.role === Role.ADMIN;
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Doctor>();
  const [message, setMessage] = useState("");
  const { data, error, isPlaceholderData, refetch } = useQuery({
    queryKey: ["doctors", page],
    queryFn: ({ signal }) =>
      apiGet(`/doctors?page=${page}&pageSize=${PAGE_SIZE}`, doctorListResponseSchema, signal),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <h1 className="text-2xl font-semibold">Doctors</h1>
      <p role="status" className="mt-4 text-sm text-emerald-800 empty:hidden">
        {message}
      </p>
      {editing && (
        <DoctorProfileDialog
          doctor={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            void queryClient.invalidateQueries({ queryKey: ["doctors"] });
            setMessage(`Saved the profile of ${editing.name}.`);
            setEditing(undefined);
          }}
        />
      )}
      {error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <p className="mt-6 text-sm text-stone-600">Loading…</p>
      ) : (
        <>
          <ul className="mt-6 grid gap-4 md:grid-cols-2">
            {data.data.map((doctor) => (
              <li key={doctor.id} className="rounded-xl border border-stone-200 bg-white p-5">
                <div className="flex items-start justify-between gap-4">
                  <h2 className="font-semibold">{doctor.name}</h2>
                  {canEdit && (
                    <button
                      type="button"
                      aria-label={`Edit profile: ${doctor.name}`}
                      onClick={() => {
                        setMessage("");
                        setEditing(doctor);
                      }}
                      className="shrink-0 text-sm font-medium text-emerald-800 hover:underline"
                    >
                      Edit profile
                    </button>
                  )}
                </div>
                <Profile profile={doctor.profile} />
                <Link
                  to={`/doctors/${doctor.id}`}
                  className="mt-3 inline-block text-sm font-medium text-emerald-800 underline"
                >
                  Hours and leave
                </Link>
              </li>
            ))}
          </ul>
          <Pager
            meta={data.meta}
            page={page}
            noun={["doctor", "doctors"]}
            busy={isPlaceholderData}
            onChange={setPage}
          />
        </>
      )}
    </>
  );
}

function Profile({ profile }: { profile: Doctor["profile"] }) {
  const years = profile?.yearsOfExperience;
  const facts = [
    profile?.qualification,
    years != null && `${years} ${years === 1 ? "year" : "years"} of experience`,
    profile?.registrationNo && `Reg. no. ${profile.registrationNo}`,
  ].filter(Boolean);
  if (facts.length === 0 && !profile?.specialization && !profile?.bio) {
    return <p className="mt-1 text-sm text-stone-600">No profile yet.</p>;
  }
  return (
    <div className="mt-1 space-y-2 text-sm">
      {profile?.specialization && (
        <p className="font-medium text-emerald-800">{profile.specialization}</p>
      )}
      {facts.length > 0 && <p className="text-stone-600">{facts.join(" · ")}</p>}
      {profile?.bio && <p className="break-words whitespace-pre-line">{profile.bio}</p>}
    </div>
  );
}
