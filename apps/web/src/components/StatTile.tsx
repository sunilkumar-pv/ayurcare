const numberFormat = new Intl.NumberFormat("en-IN");

export function StatTile({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-5">
      <dt className="text-sm text-stone-600">{label}</dt>
      <dd className="mt-1 text-3xl font-semibold">{numberFormat.format(value)}</dd>
      {hint && <dd className="mt-1 text-sm text-stone-600">{hint}</dd>}
    </div>
  );
}
