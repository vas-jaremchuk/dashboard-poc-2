// Weekly data rules (docs/spec.md, "Data model" and "Admin area > Weekly entry for Hours and
// Status Updates"): the two JSON shapes stored in widget_weeks, form validation, loading a week's
// rows and saving Hours and Status Updates together. Dependencies are injectable so the rules can
// be unit-tested without Neon.
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { dashboards, widgetWeeks } from "@/db/schema";
import {
  INVALID_HOURS_MESSAGE,
  INVALID_WEEK_MESSAGE,
  WEEKLY_DASHBOARD_NOT_FOUND_MESSAGE,
} from "@/lib/weekly-messages";
import { isWeekStart } from "@/lib/weeks";

const hoursValueSchema = z
  .number()
  .refine((value) => Number.isFinite(value) && value >= 0, { error: INVALID_HOURS_MESSAGE });

/** widget_weeks.data for Hours: each weekly hours value can be absent (null), meaning "no data". */
export const hoursWeekDataSchema = z.object({
  development: hoursValueSchema.nullable(),
  strategy_design: hoursValueSchema.nullable(),
  total: hoursValueSchema.nullable(),
});
export type HoursWeekData = z.infer<typeof hoursWeekDataSchema>;

/** widget_weeks.data for Status Updates: one array of items per section. */
export const statusWeekDataSchema = z.object({
  completed: z.array(z.string()),
  in_progress: z.array(z.string()),
  planned: z.array(z.string()),
});
export type StatusWeekData = z.infer<typeof statusWeekDataSchema>;

export interface WeeklyData {
  hours: HoursWeekData;
  status: StatusWeekData;
}

export function emptyHoursData(): HoursWeekData {
  return { development: null, strategy_design: null, total: null };
}

export function emptyStatusData(): StatusWeekData {
  return { completed: [], in_progress: [], planned: [] };
}

export function emptyWeeklyData(): WeeklyData {
  return { hours: emptyHoursData(), status: emptyStatusData() };
}

/** Flat text fields submitted by the weekly data form. */
export interface WeeklyDataFormInput {
  hoursDevelopment: string;
  hoursStrategyDesign: string;
  hoursTotal: string;
  statusCompleted: string;
  statusInProgress: string;
  statusPlanned: string;
}

export const WEEKLY_DATA_FIELDS = [
  "hoursDevelopment",
  "hoursStrategyDesign",
  "hoursTotal",
  "statusCompleted",
  "statusInProgress",
  "statusPlanned",
] as const;

export type WeeklyDataField = (typeof WEEKLY_DATA_FIELDS)[number];
export type WeeklyDataFieldErrors = Partial<Record<WeeklyDataField, string>>;

const DECIMAL_PATTERN = /^(?:\d+(?:\.\d*)?|\.\d+)$/;

const hoursFieldSchema = z.string().transform((raw, ctx) => {
  const value = raw.trim();
  if (value === "") return null;
  if (!DECIMAL_PATTERN.test(value)) {
    ctx.addIssue({ code: "custom", message: INVALID_HOURS_MESSAGE });
    return z.NEVER;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    ctx.addIssue({ code: "custom", message: INVALID_HOURS_MESSAGE });
    return z.NEVER;
  }
  return parsed;
});

/** Splits a textarea into trimmed, non-empty lines (one item per line). */
export function parseStatusLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

const statusLinesFieldSchema = z.string().transform((raw) => parseStatusLines(raw));

/** Form validation: blank hours become null, status textareas become string arrays. */
export const weeklyDataFormSchema = z.object({
  hoursDevelopment: hoursFieldSchema,
  hoursStrategyDesign: hoursFieldSchema,
  hoursTotal: hoursFieldSchema,
  statusCompleted: statusLinesFieldSchema,
  statusInProgress: statusLinesFieldSchema,
  statusPlanned: statusLinesFieldSchema,
});

export type WeeklyDataFormParsed = z.output<typeof weeklyDataFormSchema>;

function isWeeklyDataField(value: unknown): value is WeeklyDataField {
  return typeof value === "string" && (WEEKLY_DATA_FIELDS as readonly string[]).includes(value);
}

function fieldErrorsFromZod(error: z.ZodError): WeeklyDataFieldErrors {
  const errors: WeeklyDataFieldErrors = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (isWeeklyDataField(field) && !errors[field]) errors[field] = issue.message;
  }
  return errors;
}

function isUuid(value: string): boolean {
  return z.uuid().safeParse(value).success;
}

export interface StoredWidgetWeek {
  widgetType: "hours" | "status";
  data: unknown;
}

export interface WeeklyDataDeps {
  now(): Date;
  getRows(dashboardId: string, weekStart: string): Promise<StoredWidgetWeek[]>;
  dashboardExists(dashboardId: string): Promise<boolean>;
  /** Writes the Hours row and, when present, the Status Updates row in one atomic statement. */
  upsertWeeklyData(input: {
    dashboardId: string;
    weekStart: string;
    hours: HoursWeekData;
    status: StatusWeekData | null;
    now: Date;
  }): Promise<void>;
}

/** The real dependencies: Neon and the wall clock, read at call time. */
export function defaultWeeklyDataDeps(): WeeklyDataDeps {
  return {
    now: () => new Date(),
    async getRows(dashboardId, weekStart) {
      return getDb()
        .select({ widgetType: widgetWeeks.widgetType, data: widgetWeeks.data })
        .from(widgetWeeks)
        .where(
          and(
            eq(widgetWeeks.dashboardId, dashboardId),
            eq(widgetWeeks.weekStart, weekStart),
            inArray(widgetWeeks.widgetType, ["hours", "status"]),
          ),
        );
    },
    async dashboardExists(dashboardId) {
      const rows = await getDb()
        .select({ id: dashboards.id })
        .from(dashboards)
        .where(eq(dashboards.id, dashboardId))
        .limit(1);
      return rows.length > 0;
    },
    async upsertWeeklyData(input) {
      // The neon-http driver has no transactions, so the Hours and Status Updates rows go in one
      // data-modifying CTE statement; it is atomic, so both sections are always saved together.
      // An absent Status section writes no status row at all.
      const statusCte =
        input.status === null
          ? sql``
          : sql`, status_row AS (
              INSERT INTO widget_weeks (dashboard_id, widget_type, week_start, data, updated_at)
              VALUES (
                ${input.dashboardId},
                ${"status"}::widget_type,
                ${input.weekStart}::date,
                ${JSON.stringify(input.status)}::jsonb,
                ${input.now.toISOString()}::timestamptz
              )
              ON CONFLICT (dashboard_id, widget_type, week_start)
              DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
              RETURNING id
            )`;
      const statusCount = input.status === null ? sql`0` : sql`(SELECT count(*) FROM status_row)`;

      await getDb().execute(sql`
        WITH hours_row AS (
          INSERT INTO widget_weeks (dashboard_id, widget_type, week_start, data, updated_at)
          VALUES (
            ${input.dashboardId},
            ${"hours"}::widget_type,
            ${input.weekStart}::date,
            ${JSON.stringify(input.hours)}::jsonb,
            ${input.now.toISOString()}::timestamptz
          )
          ON CONFLICT (dashboard_id, widget_type, week_start)
          DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
          RETURNING id
        )${statusCte}
        SELECT (SELECT count(*) FROM hours_row) + ${statusCount} AS written
      `);
    },
  };
}

function parseStoredHours(data: unknown): HoursWeekData {
  const parsed = hoursWeekDataSchema.safeParse(data);
  return parsed.success ? parsed.data : emptyHoursData();
}

function parseStoredStatus(data: unknown): StatusWeekData {
  const parsed = statusWeekDataSchema.safeParse(data);
  return parsed.success ? parsed.data : emptyStatusData();
}

/**
 * Reads the Hours and Status Updates rows for a week. Missing or malformed rows come back as
 * empty data so a bad value never breaks the page.
 */
export async function getWeeklyData(
  dashboardId: string,
  weekStart: string,
  deps: WeeklyDataDeps = defaultWeeklyDataDeps(),
): Promise<WeeklyData> {
  if (!isUuid(dashboardId) || !isWeekStart(weekStart)) return emptyWeeklyData();

  const rows = await deps.getRows(dashboardId, weekStart);
  const data = emptyWeeklyData();
  for (const row of rows) {
    if (row.widgetType === "hours") data.hours = parseStoredHours(row.data);
    else if (row.widgetType === "status") data.status = parseStoredStatus(row.data);
  }
  return data;
}

export type WeeklyDataSaveResult =
  { ok: true; data: WeeklyData } | { ok: false; fieldErrors: WeeklyDataFieldErrors; error?: string };

/**
 * Validates both sections, checks the dashboard exists and writes the Hours and Status Updates
 * rows together. Empty hours fields are stored as null; empty status lines are dropped. When all
 * three Status fields are empty, no Status Updates row is written so Hours can be saved for a week
 * that has no status update.
 */
export async function saveWeeklyData(
  dashboardId: string,
  weekStart: string,
  raw: WeeklyDataFormInput,
  deps: WeeklyDataDeps = defaultWeeklyDataDeps(),
): Promise<WeeklyDataSaveResult> {
  if (!isUuid(dashboardId)) {
    return { ok: false, fieldErrors: {}, error: WEEKLY_DASHBOARD_NOT_FOUND_MESSAGE };
  }
  if (!isWeekStart(weekStart)) {
    return { ok: false, fieldErrors: {}, error: INVALID_WEEK_MESSAGE };
  }

  const parsed = weeklyDataFormSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFromZod(parsed.error) };
  }

  if (!(await deps.dashboardExists(dashboardId))) {
    return { ok: false, fieldErrors: {}, error: WEEKLY_DASHBOARD_NOT_FOUND_MESSAGE };
  }

  const hours: HoursWeekData = {
    development: parsed.data.hoursDevelopment,
    strategy_design: parsed.data.hoursStrategyDesign,
    total: parsed.data.hoursTotal,
  };
  const statusData: StatusWeekData = {
    completed: parsed.data.statusCompleted,
    in_progress: parsed.data.statusInProgress,
    planned: parsed.data.statusPlanned,
  };
  const hasStatus =
    statusData.completed.length > 0 || statusData.in_progress.length > 0 || statusData.planned.length > 0;
  const status = hasStatus ? statusData : null;

  await deps.upsertWeeklyData({
    dashboardId,
    weekStart,
    hours,
    status,
    now: deps.now(),
  });
  return { ok: true, data: { hours, status: status ?? emptyStatusData() } };
}
