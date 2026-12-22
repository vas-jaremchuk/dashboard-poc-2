// Week helpers for the weekly data screen (docs/spec.md, "Admin area > Weekly entry for Hours and
// Status Updates"). Weeks run Monday to Sunday and are computed in UTC using YYYY-MM-DD strings,
// so no timezone library is needed. "Today" is resolved in Eastern Time before calling these
// helpers. No server imports here.

import { easternDateOnly } from "@/lib/eastern-date";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;
const FULL_MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export type WeekParam = string | string[] | null | undefined;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function utcDate(year: number, monthIndex: number, day: number): Date {
  return new Date(Date.UTC(year, monthIndex, day));
}

/** Formats a Date as YYYY-MM-DD in UTC. */
export function formatDateOnly(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

/** Parses YYYY-MM-DD into a UTC midnight Date; returns null for malformed or impossible dates. */
export function parseDateOnly(value: string): Date | null {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = utcDate(year, month - 1, day);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return date;
}

function requireDateOnly(value: string): Date {
  const date = parseDateOnly(value);
  if (!date) throw new RangeError(`Invalid date: ${value}`);
  return date;
}

/** The Monday (YYYY-MM-DD) of the Monday-to-Sunday week that contains the date-only value. */
export function mondayOf(value: string): string {
  const date = requireDateOnly(value);
  // getUTCDay(): 0 = Sunday, 1 = Monday, ..., 6 = Saturday. Days since Monday: 0..6.
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  const monday = utcDate(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - daysSinceMonday);
  return formatDateOnly(monday);
}

/** True when value is a real YYYY-MM-DD date that falls on a Monday. */
export function isWeekStart(value: string): boolean {
  const date = parseDateOnly(value);
  return date !== null && date.getUTCDay() === 1;
}

/** Moves a YYYY-MM-DD date by delta weeks (negative goes back). */
export function addWeeks(monday: string, delta: number): string {
  const date = requireDateOnly(monday);
  return formatDateOnly(new Date(date.getTime() + delta * 7 * MS_PER_DAY));
}

/** ISO 8601 week number for the week containing monday. */
export function isoWeekNumber(monday: string): number {
  const date = requireDateOnly(monday);
  // The ISO week number is the week containing that week's Thursday.
  const thursday = new Date(date.getTime() + 3 * MS_PER_DAY);
  const startOfYear = utcDate(thursday.getUTCFullYear(), 0, 1);
  const dayOfYear = Math.floor((thursday.getTime() - startOfYear.getTime()) / MS_PER_DAY) + 1;
  return Math.floor((dayOfYear - 1) / 7) + 1;
}

/** Human label for a week, for example "14–20 Dec 2026 · ISO week 51". */
export function weekLabel(monday: string): string {
  const start = requireDateOnly(monday);
  const end = new Date(start.getTime() + 6 * MS_PER_DAY);
  const startYear = start.getUTCFullYear();
  const endYear = end.getUTCFullYear();
  const startMonth = MONTH_NAMES[start.getUTCMonth()] ?? "";
  const endMonth = MONTH_NAMES[end.getUTCMonth()] ?? "";
  const startDay = start.getUTCDate();
  const endDay = end.getUTCDate();

  let range: string;
  if (startYear !== endYear) {
    range = `${startDay} ${startMonth} ${startYear} – ${endDay} ${endMonth} ${endYear}`;
  } else if (startMonth !== endMonth) {
    range = `${startDay} ${startMonth} – ${endDay} ${endMonth} ${startYear}`;
  } else {
    range = `${startDay}–${endDay} ${startMonth} ${startYear}`;
  }
  return `${range} · ISO week ${isoWeekNumber(monday)}`;
}

/** The first day (YYYY-MM-01) of the month that monday falls in. */
export function monthOfWeek(monday: string): string {
  const date = requireDateOnly(monday);
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-01`;
}

/** Human label for a month, for example "December 2026". */
export function monthLabel(month: string): string {
  const date = requireDateOnly(month);
  if (date.getUTCDate() !== 1) throw new RangeError(`Not a month start: ${month}`);
  return `${FULL_MONTH_NAMES[date.getUTCMonth()] ?? ""} ${date.getUTCFullYear()}`;
}

/** The first day (YYYY-MM-01) of the calendar quarter that monday falls in (Jan–Mar, Apr–Jun, …). */
export function quarterOfWeek(monday: string): string {
  const date = requireDateOnly(monday);
  const quarterStartMonth = Math.floor(date.getUTCMonth() / 3) * 3;
  return `${date.getUTCFullYear()}-${pad2(quarterStartMonth + 1)}-01`;
}

/** Human label for a quarter, for example "Q4 2026". */
export function quarterLabel(quarterMonth: string): string {
  const date = requireDateOnly(quarterMonth);
  if (date.getUTCDate() !== 1) throw new RangeError(`Not a quarter start: ${quarterMonth}`);
  const quarter = Math.floor(date.getUTCMonth() / 3) + 1;
  return `Q${quarter} ${date.getUTCFullYear()}`;
}

/**
 * Resolves the `week` query param: a valid Monday (YYYY-MM-DD) is kept, while a missing, repeated
 * or invalid value opens the week containing today's date in Eastern Time.
 */
export function resolveWeekParam(value: WeekParam, now: Date = new Date()): string {
  if (typeof value === "string" && isWeekStart(value)) return value;
  return mondayOf(easternDateOnly(now));
}
