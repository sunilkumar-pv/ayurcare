import type { LucideIcon } from "lucide-react";
import { cardClass } from "../lib/styles.ts";

const numberFormat = new Intl.NumberFormat("en-IN");

type StatTileProps = { label: string; value: number; icon: LucideIcon; hint?: string };

export function StatTile({ label, value, icon: Icon, hint }: StatTileProps) {
  return (
    <div className={`relative p-5 pr-20 ${cardClass}`}>
      <dt className="text-sm font-medium text-stone-600">{label}</dt>
      <dd className="mt-1 text-3xl font-semibold text-emerald-900">{numberFormat.format(value)}</dd>
      {hint && <dd className="mt-1 text-sm text-stone-600">{hint}</dd>}
      <dd
        aria-hidden="true"
        className="absolute top-5 right-5 grid size-11 place-items-center rounded-full bg-emerald-100 text-emerald-800"
      >
        <Icon className="size-5" />
      </dd>
    </div>
  );
}
