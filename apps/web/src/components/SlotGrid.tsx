import type { SlotStatus } from "@ayurcare/shared";
import { useSlots } from "../lib/appointments.ts";
import { formatClock } from "../lib/format.ts";
import { LoadError } from "./LoadError.tsx";

const slotClass: Record<SlotStatus, string> = {
  AVAILABLE: "border-emerald-700 bg-white text-emerald-900 hover:bg-emerald-50",
  BOOKED: "border-stone-200 bg-stone-200 text-stone-700",
  BLOCKED: "border-dashed border-stone-300 text-stone-500",
};
const slotLabels: Record<SlotStatus, string> = {
  AVAILABLE: "Free",
  BOOKED: "Booked",
  BLOCKED: "Closed",
};

type Props = {
  doctorId: string;
  date: string;
  /** The chosen slot, when the grid is part of a form. */
  selected?: string;
  /** Without it, the slots are only shown. */
  onSelect?: (slotStart: string) => void;
};

/** A doctor's day in slots. Only free ones can be chosen. */
export function SlotGrid({ doctorId, date, selected, onSelect }: Props) {
  const { data, error, refetch } = useSlots(doctorId, date);
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />;
  if (!data) return <p className="text-sm text-stone-600">Loading…</p>;

  const { closedReason, slots } = data.data;
  return (
    <>
      {closedReason && <p className="mb-3 text-sm text-amber-900">{closedReason}.</p>}
      {slots.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {slots.map(({ slotStart, status }) => (
            <li key={slotStart}>
              <button
                type="button"
                disabled={status !== "AVAILABLE" || !onSelect}
                aria-pressed={selected === undefined ? undefined : selected === slotStart}
                onClick={() => onSelect?.(slotStart)}
                className={`w-full rounded-md border px-2 py-2 text-sm aria-pressed:bg-emerald-800 aria-pressed:text-white ${slotClass[status]}`}
              >
                <span className="block font-medium">{formatClock(slotStart)}</span>
                <span className="block text-xs">{slotLabels[status]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
