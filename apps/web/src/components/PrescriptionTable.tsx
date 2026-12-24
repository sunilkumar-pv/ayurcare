import type { Prescription } from "@ayurcare/shared";
import { foodRelationLabels, formatTiming } from "../lib/clinical.ts";

export function PrescriptionTable({ items }: { items: Prescription["items"] }) {
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-stone-200 text-stone-600">
          <tr>
            {["Medicine", "Dosage", "When", "Taken with", "Days", "Instructions"].map((heading) => (
              <th key={heading} scope="col" className="py-2 pr-4 font-medium">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {items.map((item, index) => (
            // The items have no id, and the list is replaced as a whole.
            <tr key={index} className="break-inside-avoid align-top">
              <td className="py-2 pr-4 font-medium">{item.medicineName}</td>
              <td className="py-2 pr-4">{item.dosage}</td>
              <td className="py-2 pr-4">
                {[
                  formatTiming(item.timing),
                  item.foodRelation && foodRelationLabels[item.foodRelation].toLowerCase(),
                ]
                  .filter(Boolean)
                  .join(", ") || "—"}
              </td>
              <td className="py-2 pr-4">{item.anupana ?? "—"}</td>
              <td className="py-2 pr-4">{item.durationDays ?? "—"}</td>
              <td className="py-2">{item.instructions ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
