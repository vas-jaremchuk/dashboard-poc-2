// Hours rules for the public widget (docs/spec.md, "Hours & Retainer Overview"). Hours values are
// entered by admins and shown as saved; the only calculation is utilization (used / available).
// No server imports, so the client widget can use these helpers directly.
import { HOURS_DASH } from "@/lib/hours-messages";
import type { HoursWeekData, MonthData } from "@/lib/weekly-data";

export type HoursWeekMap = Readonly<Record<string, HoursWeekData>>;
export type HoursMonthMap = Readonly<Record<string, MonthData>>;
export type HoursQuarterData = Pick<HoursWeekData, "development" | "strategy_design" | "total">;
export type HoursQuarterMap = Readonly<Record<string, HoursQuarterData>>;

export type HoursTab = "week" | "month" | "quarter";

/** True when at least one of the saved hours fields is present (0 counts, null does not). */
export function hoursValuesHasData(
  data: { development: number | null; strategy_design: number | null; total: number | null } | undefined,
): boolean {
  if (!data) return false;
  return data.development !== null || data.strategy_design !== null || data.total !== null;
}

/** True when at least one month or retainer field is present (0 counts, null does not). */
export function monthHasData(data: MonthData | undefined): boolean {
  if (!data) return false;
  return (
    hoursValuesHasData(data) ||
    data.retainerPurchased !== null ||
    data.additionalApproved !== null ||
    data.available !== null ||
    data.used !== null ||
    data.remaining !== null
  );
}

function uniqueSortedDesc(values: string[]): string[] {
  return [...new Set(values)].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
}

/** Week starts that have at least one saved hours field, newest first. */
export function weekPeriodsWithData(weeks: HoursWeekMap): string[] {
  const result: string[] = [];
  for (const [weekStart, data] of Object.entries(weeks)) {
    if (hoursValuesHasData(data)) result.push(weekStart);
  }
  return uniqueSortedDesc(result);
}

/** Month starts that have at least one saved month or retainer field, newest first. */
export function monthPeriodsWithData(months: HoursMonthMap): string[] {
  const result: string[] = [];
  for (const [month, data] of Object.entries(months)) {
    if (monthHasData(data)) result.push(month);
  }
  return uniqueSortedDesc(result);
}

/** Quarter starts that have at least one saved quarter field, newest first. */
export function quarterPeriodsWithData(quarters: HoursQuarterMap): string[] {
  const result: string[] = [];
  for (const [quarter, data] of Object.entries(quarters)) {
    if (hoursValuesHasData(data)) result.push(quarter);
  }
  return uniqueSortedDesc(result);
}

/** Periods for one tab, newest first. */
export function periodsForTab(
  tab: HoursTab,
  weeks: HoursWeekMap,
  months: HoursMonthMap,
  quarters: HoursQuarterMap,
): string[] {
  switch (tab) {
    case "week":
      return weekPeriodsWithData(weeks);
    case "month":
      return monthPeriodsWithData(months);
    case "quarter":
      return quarterPeriodsWithData(quarters);
  }
}

/** The latest period with data for a tab, or null when the tab has no data. */
export function defaultPeriodForTab(
  tab: HoursTab,
  weeks: HoursWeekMap,
  months: HoursMonthMap,
  quarters: HoursQuarterMap,
): string | null {
  return periodsForTab(tab, weeks, months, quarters)[0] ?? null;
}

/** First tab that has a period with data (Week, then Month, then Quarter), otherwise Week. */
export function defaultHoursTab(
  weeks: HoursWeekMap,
  months: HoursMonthMap,
  quarters: HoursQuarterMap,
): HoursTab {
  if (weekPeriodsWithData(weeks).length > 0) return "week";
  if (monthPeriodsWithData(months).length > 0) return "month";
  if (quarterPeriodsWithData(quarters).length > 0) return "quarter";
  return "week";
}

/**
 * Utilization as a fraction: used divided by available. Empty when used or available is missing,
 * or when available is 0. Never clamped, so values above 100% are preserved.
 */
export function utilization(
  used: number | null | undefined,
  available: number | null | undefined,
): number | null {
  if (used === null || used === undefined) return null;
  if (available === null || available === undefined) return null;
  if (!(available > 0)) return null;
  return used / available;
}

/** Formats a saved hours value as "77.25 h", "25 h", "0 h" or "—" when absent. */
export function formatHours(value: number | null | undefined): string {
  if (value === null || value === undefined) return HOURS_DASH;
  const text = String(value === 0 ? 0 : value).replace(/^-/, "−");
  return `${text} h`;
}

/** Formats utilization as a percentage with one decimal place, or "—" when absent. */
export function formatUtilization(value: number | null | undefined): string {
  if (value === null || value === undefined) return HOURS_DASH;
  return `${(value * 100).toFixed(1)}%`;
}

/** Width of the utilization bar, capped at full and "0.0%" when utilization is empty. */
export function utilizationBarWidth(value: number | null | undefined): string {
  if (value === null || value === undefined) return "0.0%";
  const clamped = Math.min(1, Math.max(0, value));
  return `${(clamped * 100).toFixed(1)}%`;
}

/**
 * Fractions for the Development / Strategy & Design split bar, based only on the two saved
 * category values. Missing categories count as 0 here; both 0 gives empty widths.
 */
export function splitBarFractions(
  development: number | null | undefined,
  strategyDesign: number | null | undefined,
): { development: number; strategyDesign: number } {
  const dev = development !== null && development !== undefined && development > 0 ? development : 0;
  const strategy =
    strategyDesign !== null && strategyDesign !== undefined && strategyDesign > 0 ? strategyDesign : 0;
  const total = dev + strategy;
  if (total <= 0) return { development: 0, strategyDesign: 0 };
  return { development: dev / total, strategyDesign: strategy / total };
}

/** Formats a bar fraction as a percentage with two decimals, as in the expected views. */
export function formatBarPercent(fraction: number): string {
  return `${(fraction * 100).toFixed(2)}%`;
}
