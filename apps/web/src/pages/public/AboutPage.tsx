import { LoadError } from "../../components/LoadError.tsx";
import { hospital } from "../../lib/hospital.ts";
import { useWebsite } from "../../lib/website.ts";

export function AboutPage() {
  const { data, error, refetch } = useWebsite();
  return (
    <>
      <h1 className="text-3xl font-semibold text-emerald-900">About {hospital.name}</h1>
      <div className="mt-4 max-w-2xl space-y-4 text-stone-700">
        {hospital.about.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>
      <h2 className="mt-10 text-2xl font-semibold">Our doctors</h2>
      {error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <p className="mt-4 text-sm text-stone-600">Loading…</p>
      ) : (
        <ul className="mt-4 grid items-start gap-4 sm:grid-cols-2">
          {data.data.doctors.map((doctor) => (
            <li key={doctor.id} className="rounded-xl border border-stone-200 bg-white p-5">
              <h3 className="text-lg font-medium">{doctor.name}</h3>
              {doctor.specialization && <p className="text-emerald-800">{doctor.specialization}</p>}
              {doctor.qualification && (
                <p className="mt-1 text-sm text-stone-600">{doctor.qualification}</p>
              )}
              {doctor.bio && (
                <p className="mt-3 text-sm break-words whitespace-pre-line">{doctor.bio}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
