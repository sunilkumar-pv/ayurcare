export { ageOn, formatDate, genderLabels } from "@ayurcare/shared";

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

const clockFormat = new Intl.DateTimeFormat("en-IN", {
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

/** The time of day of an ISO time from the API, in India. */
export const formatClock = (iso: string) => clockFormat.format(new Date(iso));

const longDateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "full", timeZone: "UTC" });

/** A YYYY-MM-DD date with its day of the week. */
export const formatLongDate = (date: string) => longDateFormat.format(new Date(date));
