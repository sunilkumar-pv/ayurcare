/** An option for each label, after an empty one. */
export function LabelOptions({
  labels,
  empty = "—",
}: {
  labels: Record<string, string>;
  empty?: string;
}) {
  return (
    <>
      <option value="">{empty}</option>
      {Object.entries(labels).map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </>
  );
}
