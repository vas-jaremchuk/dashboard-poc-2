// Loads all Status Updates weeks for a dashboard public view. Injectable deps keep this testable
// without Neon.
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { widgetWeeks } from "@/db/schema";
import type { StatusWeekMap } from "@/lib/status";
import { emptyStatusData, type StatusWeekData, statusWeekDataSchema } from "@/lib/weekly-data";

export interface StatusData {
  weeks: StatusWeekMap;
}

export interface StoredStatusWeek {
  weekStart: string;
  data: unknown;
}

export interface StatusDataDeps {
  getStatusWeeks(dashboardId: string): Promise<StoredStatusWeek[]>;
}

function isUuid(value: string): boolean {
  return z.uuid().safeParse(value).success;
}

function parseStatusWeek(data: unknown): StatusWeekData {
  const parsed = statusWeekDataSchema.safeParse(data);
  return parsed.success ? parsed.data : emptyStatusData();
}

export function buildStatusData(weekRows: readonly StoredStatusWeek[]): StatusData {
  const weeks: Record<string, StatusWeekData> = {};
  for (const row of weekRows) {
    weeks[row.weekStart] = parseStatusWeek(row.data);
  }
  return { weeks };
}

export function defaultStatusDataDeps(): StatusDataDeps {
  return {
    async getStatusWeeks(dashboardId) {
      return getDb()
        .select({ weekStart: widgetWeeks.weekStart, data: widgetWeeks.data })
        .from(widgetWeeks)
        .where(and(eq(widgetWeeks.dashboardId, dashboardId), eq(widgetWeeks.widgetType, "status")));
    },
  };
}

/** All status weeks for one dashboard, with malformed JSON treated as empty lists. */
export async function getStatusData(
  dashboardId: string,
  deps: StatusDataDeps = defaultStatusDataDeps(),
): Promise<StatusData> {
  if (!isUuid(dashboardId)) return { weeks: {} };

  const weekRows = await deps.getStatusWeeks(dashboardId);
  return buildStatusData(weekRows);
}
