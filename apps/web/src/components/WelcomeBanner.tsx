import type { ReactNode } from "react";
import { todayInIndia } from "@ayurcare/shared";
import { formatLongDate } from "../lib/format.ts";

/** The top of the logged-in home page, with the hospital illustration on wider screens. */
export function WelcomeBanner({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-emerald-900/10 bg-[#f9fdf9] px-6 py-8 shadow-md shadow-emerald-900/5 sm:px-8">
      <div
        aria-hidden="true"
        className="absolute inset-y-0 right-0 hidden w-1/2 bg-[url(/assets/images/hero.webp)] bg-cover bg-[center_60%] mask-l-from-60% md:block"
      />
      <div className="relative md:max-w-1/2">
        <p className="text-sm font-medium text-emerald-800">{formatLongDate(todayInIndia())}</p>
        <h1 className="mt-1 text-3xl font-semibold break-words text-emerald-900">
          Welcome, {name}
        </h1>
        <p className="mt-2 text-stone-700">{children}</p>
      </div>
    </section>
  );
}
