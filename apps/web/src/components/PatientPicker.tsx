import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { type PatientListItem, patientListResponseSchema } from "@ayurcare/shared";
import { apiErrorMessage, apiGet } from "../lib/api.ts";
import { TextField } from "./TextField.tsx";

type Props = {
  selected?: PatientListItem;
  onSelect: (patient?: PatientListItem) => void;
  error?: string;
};

/** Finds a registered patient by name, ID, phone or email. */
export function PatientPicker({ selected, onSelect, error }: Props) {
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  // Search once typing pauses, not on every key.
  useEffect(() => {
    const timer = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const { data, error: loadError } = useQuery({
    queryKey: ["patients", "picker", q],
    queryFn: ({ signal }) =>
      apiGet(
        `/patients?${new URLSearchParams({ q, pageSize: "5" })}`,
        patientListResponseSchema,
        signal,
      ),
    enabled: q !== "" && !selected,
    placeholderData: keepPreviousData,
  });

  if (selected) {
    return (
      <div className="flex items-center justify-between gap-4 rounded-md border border-stone-300 px-3 py-2 text-sm">
        <span>
          <span className="font-medium">{selected.name}</span> · {selected.patientCode} ·{" "}
          {selected.phone}
        </span>
        <button
          type="button"
          onClick={() => onSelect(undefined)}
          className="font-medium text-emerald-800 underline"
        >
          Change
        </button>
      </div>
    );
  }
  return (
    <div>
      <TextField
        name="patientSearch"
        label="Find a patient"
        type="search"
        placeholder="Name, patient ID, phone or email"
        autoComplete="off"
        maxLength={100}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        error={error ?? (loadError ? apiErrorMessage(loadError) : undefined)}
      />
      {q !== "" && data && (
        <ul className="mt-2 divide-y divide-stone-100 rounded-md border border-stone-200 text-sm">
          {data.data.length === 0 && <li className="px-3 py-2 text-stone-600">Nobody found.</li>}
          {data.data.map((patient) => (
            <li key={patient.id}>
              <button
                type="button"
                onClick={() => onSelect(patient)}
                className="w-full px-3 py-2 text-left hover:bg-stone-100"
              >
                <span className="font-medium">{patient.name}</span> · {patient.patientCode} ·{" "}
                {patient.phone}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
