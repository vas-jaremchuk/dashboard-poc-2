// Loads all saved Hours weeks, months and quarters for a dashboard public view. Injectable deps
// keep this testable without Neon. Hours values are returned as saved; no totals are calculated.
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { widgetMonths, widgetQuarters, widgetWeeks } from "@/db/schema";
import type { HoursMonthMap, HoursQuarterMap, HoursWeekMap } from "@/lib/hours";
import {
  emptyHoursData,
  emptyMonthData,
  emptyQuarterData,
  type HoursWeekData,
  hoursWeekDataSchema,
  type MonthData,
  monthDataSchema,
  quarterDataSchema,
} from "@/lib/weekly-data";

export interface HoursData {
  weeks: HoursWeekMap;
  months: HoursMonthMap;
  quarters: HoursQuarterMap;
}

export interface StoredHoursWeek {
  weekStart: string;
  data: unknown;
}

export interface StoredHoursMonth {
  month: string;
  development: unknown;
  strategy_design: unknown;
  total: unknown;
  retainerPurchased: unknown;
  additionalApproved: unknown;
  available: unknown;
  used: unknown;
  remaining: unknown;
}

export interface StoredHoursQuarter {
  quarter: string;
  development: unknown;
  strategy_design: unknown;
  total: unknown;
}

export interface HoursDataDeps {
  getHourWeeks(dashboardId: string): Promise<StoredHoursWeek[]>;
  getHoursMonths(dashboardId: string): Promise<StoredHoursMonth[]>;
  getHoursQuarters(dashboardId: string): Promise<StoredHoursQuarter[]>;
}

function isUuid(value: string): boolean {
  return z.uuid().safeParse(value).success;
}

function parseHoursWeek(data: unknown): HoursWeekData {
  const parsed = hoursWeekDataSchema.safeParse(data);
  return parsed.success ? parsed.data : emptyHoursData();
}

function parseHoursMonth(row: StoredHoursMonth): MonthData {
  const parsed = monthDataSchema.safeParse({
    development: row.development,
    strategy_design: row.strategy_design,
    total: row.total,
    retainerPurchased: row.retainerPurchased,
    additionalApproved: row.additionalApproved,
    available: row.available,
    used: row.used,
    remaining: row.remaining,
  });
  return parsed.success ? parsed.data : emptyMonthData();
}

function parseHoursQuarter(row: StoredHoursQuarter): HoursWeekData {
  const parsed = quarterDataSchema.safeParse({
    development: row.development,
    strategy_design: row.strategy_design,
    total: row.total,
  });
  return parsed.success ? parsed.data : emptyQuarterData();
}

export function buildHoursData(
  weekRows: readonly StoredHoursWeek[],
  monthRows: readonly StoredHoursMonth[],
  quarterRows: readonly StoredHoursQuarter[],
): HoursData {
  const weeks: Record<string, HoursWeekData> = {};
  for (const row of weekRows) {
    weeks[row.weekStart] = parseHoursWeek(row.data);
  }
  const months: Record<string, MonthData> = {};
  for (const row of monthRows) {
    months[row.month] = parseHoursMonth(row);
  }
  const quarters: Record<string, HoursWeekData> = {};
  for (const row of quarterRows) {
    quarters[row.quarter] = parseHoursQuarter(row);
  }
  return { weeks, months, quarters };
}

export function defaultHoursDataDeps(): HoursDataDeps {
  return {
    async getHourWeeks(dashboardId) {
      return getDb()
        .select({ weekStart: widgetWeeks.weekStart, data: widgetWeeks.data })
        .from(widgetWeeks)
        .where(and(eq(widgetWeeks.dashboardId, dashboardId), eq(widgetWeeks.widgetType, "hours")));
    },
    async getHoursMonths(dashboardId) {
      return getDb()
        .select({
          month: widgetMonths.month,
          development: widgetMonths.development,
          strategy_design: widgetMonths.strategyDesign,
          total: widgetMonths.total,
          retainerPurchased: widgetMonths.retainerPurchased,
          additionalApproved: widgetMonths.additionalApproved,
          available: widgetMonths.available,
          used: widgetMonths.used,
          remaining: widgetMonths.remaining,
        })
        .from(widgetMonths)
        .where(eq(widgetMonths.dashboardId, dashboardId));
    },
    async getHoursQuarters(dashboardId) {
      return getDb()
        .select({
          quarter: widgetQuarters.quarter,
          development: widgetQuarters.development,
          strategy_design: widgetQuarters.strategyDesign,
          total: widgetQuarters.total,
        })
        .from(widgetQuarters)
        .where(eq(widgetQuarters.dashboardId, dashboardId));
    },
  };
}

/** All saved Hours weeks, months and quarters for one dashboard; malformed rows mean no data. */
export async function getHoursData(
  dashboardId: string,
  deps: HoursDataDeps = defaultHoursDataDeps(),
): Promise<HoursData> {
  if (!isUuid(dashboardId)) return { weeks: {}, months: {}, quarters: {} };

  const [weekRows, monthRows, quarterRows] = await Promise.all([
    deps.getHourWeeks(dashboardId),
    deps.getHoursMonths(dashboardId),
    deps.getHoursQuarters(dashboardId),
  ]);

  return buildHoursData(weekRows, monthRows, quarterRows);
}
