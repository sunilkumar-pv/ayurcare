const timeFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

/** An ISO time from the API, shown in Indian time. */
export const formatTime = (iso: string) => timeFormat.format(new Date(iso));
