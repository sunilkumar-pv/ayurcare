import { FoodRelation, type Prescription, Timing } from "./clinical.ts";
import { type Gender, todayInIndia } from "./common.ts";

// How values are written for people. Shared, so the web page and the PDF of a prescription match.

export const genderLabels: Record<Gender, string> = {
  MALE: "Male",
  FEMALE: "Female",
  OTHER: "Other",
};

export const timingLabels: Record<Timing, string> = {
  MORNING: "Morning",
  NOON: "Noon",
  NIGHT: "Night",
};

export const foodRelationLabels: Record<FoodRelation, string> = {
  BEFORE_FOOD: "Before food",
  AFTER_FOOD: "After food",
};

/** "Morning, Night", always in the order of the day. */
export function formatTiming(timing: Timing[]) {
  return Object.values(Timing)
    .filter((time) => timing.includes(time))
    .map((time) => timingLabels[time])
    .join(", ");
}

const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });

/** A date without a time (YYYY-MM-DD), such as a date of birth. */
export const formatDate = (date: string) => dateFormat.format(new Date(date));

/** Age in whole years. Dates are YYYY-MM-DD, so month and day can be compared as text. */
export function ageOn(dateOfBirth: string, today = todayInIndia()) {
  const years = Number(today.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  return today.slice(5) < dateOfBirth.slice(5) ? years - 1 : years;
}

export const PRESCRIPTION_HEADINGS = [
  "Medicine",
  "Dosage",
  "When",
  "Taken with",
  "Days",
  "Instructions",
] as const;

/** One medicine as table cells, in the order of PRESCRIPTION_HEADINGS. */
export function prescriptionCells(item: Prescription["items"][number]) {
  const food = item.foodRelation && foodRelationLabels[item.foodRelation].toLowerCase();
  return [
    item.medicineName,
    item.dosage,
    [formatTiming(item.timing), food].filter(Boolean).join(", ") || "—",
    item.anupana ?? "—",
    item.durationDays?.toString() ?? "—",
    item.instructions ?? "—",
  ];
}
