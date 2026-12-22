// "Today" is the date in Eastern Time (docs/spec.md, "Decisions"), not the server's or UTC date.
// No server imports here so both server and client code can use it.

const EASTERN_TIME_ZONE = "America/New_York";

const easternDateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: EASTERN_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Formats now as YYYY-MM-DD in Eastern Time (America/New_York). */
export function easternDateOnly(now: Date = new Date()): string {
  const parts = easternDateFormatter.formatToParts(now);
  let year = "";
  let month = "";
  let day = "";
  for (const part of parts) {
    if (part.type === "year") year = part.value;
    else if (part.type === "month") month = part.value;
    else if (part.type === "day") day = part.value;
  }
  return `${year.padStart(4, "0")}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}
