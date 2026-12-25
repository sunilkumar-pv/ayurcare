import { type Prescription, PRESCRIPTION_HEADINGS, prescriptionCells } from "@ayurcare/shared";

export function PrescriptionTable({ items }: { items: Prescription["items"] }) {
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-stone-200 text-stone-600">
          <tr>
            {PRESCRIPTION_HEADINGS.map((heading) => (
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
              {prescriptionCells(item).map((cell, column) => (
                <td key={column} className="py-2 pr-4 first:font-medium last:pr-0">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
