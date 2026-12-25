import { Link } from "react-router";
import { DoctorPhoto } from "../../components/DoctorPhoto.tsx";
import { LoadError } from "../../components/LoadError.tsx";
import { Stars } from "../../components/Stars.tsx";
import { formatDay } from "../../lib/format.ts";
import { hospital } from "../../lib/hospital.ts";
import { useWebsite } from "../../lib/website.ts";

/** The website's home page. After logging in, users go to HomePage instead. */
export function WelcomePage() {
  return (
    <>
      <section className="relative overflow-hidden rounded-2xl border border-emerald-900/10 bg-[#f9fdf9] px-6 pt-10 pb-64 sm:px-10 md:py-20">
        {/* The illustration: below the text on phones, beside it on wider screens. */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-60 bg-[url(/assets/images/hero.webp)] bg-cover bg-bottom mask-t-from-80% md:inset-y-0 md:left-auto md:h-auto md:w-3/5 md:bg-right-bottom md:mask-t-from-100% md:mask-l-from-70%"
        />
        <div className="relative">
          <h1 className="text-[clamp(1.125rem,6vw,1.5rem)] font-semibold whitespace-pre-line text-emerald-900 sm:text-3xl lg:text-4xl">
            {hospital.tagline}
          </h1>
          <p className="mt-5 text-lg text-stone-700 md:max-w-xs lg:max-w-sm">{hospital.intro}</p>
          <div className="mt-8 flex flex-wrap gap-3 md:max-w-xs lg:max-w-sm">
            <Link
              to="/contact"
              className="rounded-md bg-emerald-800 px-5 py-2.5 font-medium text-white hover:bg-emerald-900"
            >
              Contact us
            </Link>
            <Link
              to="/about"
              className="rounded-md border border-emerald-800/30 bg-white px-5 py-2.5 font-medium text-emerald-900 hover:bg-emerald-50"
            >
              About the hospital
            </Link>
          </div>
        </div>
      </section>
      <LiveSections />
    </>
  );
}

function LiveSections() {
  const { data, error, refetch } = useWebsite();
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />;
  if (!data) return <p className="text-sm text-stone-600">Loading…</p>;

  const { doctors, rating, comments } = data.data;
  return (
    <>
      {doctors.length > 0 && (
        <section aria-labelledby="doctors" className="mt-8">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="doctors" className="text-2xl font-semibold text-emerald-900">
              Our doctors
            </h2>
            <Link to="/about" className="text-sm font-medium text-emerald-800 underline">
              Read more
            </Link>
          </div>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {doctors.map((doctor) => (
              <li
                key={doctor.id}
                className="flex items-center gap-4 rounded-xl border border-emerald-900/10 bg-white p-5 shadow-md shadow-emerald-900/5"
              >
                <DoctorPhoto />
                <div className="min-w-0">
                  <p className="font-medium break-words">{doctor.name}</p>
                  {doctor.specialization && (
                    <p className="mt-1 text-sm break-words text-emerald-800">
                      {doctor.specialization}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {rating.average !== null && (
        <section aria-labelledby="ratings" className="mt-12">
          <h2 id="ratings" className="text-2xl font-semibold text-emerald-900">
            What patients say
          </h2>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-3xl font-semibold">{rating.average.toFixed(1)}</span>
            <span className="text-stone-600">
              out of 5, from {rating.count} {rating.count === 1 ? "rating" : "ratings"}
            </span>
          </p>
          <ul className="mt-4 grid items-start gap-4 sm:grid-cols-2">
            {comments.map(({ id, stars, comment, createdAt }) => (
              <li
                key={id}
                className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-md shadow-emerald-900/5"
              >
                <Stars value={stars} />
                <p className="mt-2 break-words whitespace-pre-line">{comment}</p>
                <p className="mt-2 text-sm text-stone-600">Patient · {formatDay(createdAt)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
