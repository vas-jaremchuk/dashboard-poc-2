// Status week selection for the public widget (docs/spec.md, "Status Updates & Planned Work"). No
// server imports; week strings are Monday YYYY-MM-DD dates in UTC.
import type { StatusWeekData } from "@/lib/weekly-data";
import { addWeeks, parseDateOnly } from "@/lib/weeks";

export type StatusWeekMap = Readonly<Record<string, StatusWeekData>>;

/** True when at least one of the three lists has an item. */
export function statusWeekHasContent(data: StatusWeekData | undefined): boolean {
  if (!data) return false;
  return data.completed.length > 0 || data.in_progress.length > 0 || data.planned.length > 0;
}

function uniqueSortedDesc(values: string[]): string[] {
  return [...new Set(values)].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
}

function isDateOnly(value: string): boolean {
  return parseDateOnly(value) !== null;
}

/** Week starts that have status content in any list, newest first. */
export function weekPeriodsWithStatusData(weeks: StatusWeekMap): string[] {
  const result: string[] = [];
  for (const [monday, data] of Object.entries(weeks)) {
    if (isDateOnly(monday) && statusWeekHasContent(data)) result.push(monday);
  }
  return uniqueSortedDesc(result);
}

export function latestWeekWithStatusData(weeks: StatusWeekMap): string | null {
  return weekPeriodsWithStatusData(weeks)[0] ?? null;
}

export function defaultSelectedStatusWeek(weeks: StatusWeekMap): string | null {
  return latestWeekWithStatusData(weeks);
}

/**
 * Every week from the latest week with content back through the earliest week with content,
 * newest first (including gaps with no saved row). Stops if a stored week key is not seven days
 * apart from the others so a bad date cannot loop forever.
 */
export function weeksForStatusPicker(weeks: StatusWeekMap): string[] {
  const withContent = weekPeriodsWithStatusData(weeks);
  if (withContent.length === 0) return [];
  const latest = withContent[0] as string;
  const earliest = withContent[withContent.length - 1] as string;
  const result: string[] = [];
  let current = latest;
  while (current >= earliest) {
    result.push(current);
    if (current === earliest) break;
    const previous = addWeeks(current, -1);
    if (previous >= current) break;
    current = previous;
  }
  return result;
}
