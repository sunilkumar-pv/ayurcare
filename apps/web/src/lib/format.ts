import { todayInIndia } from "@ayurcare/shared";

const timeFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

/** An ISO time from the API, shown in Indian time. */
export const formatTime = (iso: string) => timeFormat.format(new Date(iso));

const dayFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "Asia/Kolkata",
});

/** The day of an ISO time from the API, in India. */
export const formatDay = (iso: string) => dayFormat.format(new Date(iso));

const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });

/** A date without a time (YYYY-MM-DD), such as a date of birth. */
export const formatDate = (date: string) => dateFormat.format(new Date(date));

export const genderLabels = { MALE: "Male", FEMALE: "Female", OTHER: "Other" };

/** Age in whole years. Dates are YYYY-MM-DD, so month and day can be compared as text. */
export function ageOn(dateOfBirth: string, today = todayInIndia()) {
  const years = Number(today.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  return today.slice(5) < dateOfBirth.slice(5) ? years - 1 : years;
}
