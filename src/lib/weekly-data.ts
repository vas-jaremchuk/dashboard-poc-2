// Weekly data rules (docs/spec.md, "Data model" and "Admin area > Weekly entry for Hours and
// Status Updates"): the Hours data for the week, month and quarter, the retainer, Status Updates,
// form validation, loading a week's rows and saving everything together. Dependencies are
// injectable so the rules can be unit-tested without Neon.
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { dashboards, widgetMonths, widgetQuarters, widgetWeeks } from "@/db/schema";
import { validateStatusLine } from "@/lib/status-lines";
import { STATUS_REQUIRED_MESSAGE } from "@/lib/status-messages";
import {
  HOURS_TOTAL_MISMATCH_MESSAGE,
  INVALID_DB_HOURS_MESSAGE,
  INVALID_HOURS_MESSAGE,
  INVALID_REMAINING_HOURS_MESSAGE,
  INVALID_WEEK_MESSAGE,
  WEEKLY_DASHBOARD_NOT_FOUND_MESSAGE,
} from "@/lib/weekly-messages";
import { isWeekStart, monthOfWeek, quarterOfWeek } from "@/lib/weeks";

const MAX_DB_HOURS = 99999.99;

const hoursValueSchema = z
  .number()
  .refine((value) => Number.isFinite(value) && value >= 0, { error: INVALID_HOURS_MESSAGE });

const dbHoursValueSchema = z
  .number()
  .refine((value) => Number.isFinite(value) && value >= 0 && value <= MAX_DB_HOURS, {
    error: INVALID_DB_HOURS_MESSAGE,
  });

const dbRemainingValueSchema = z
  .number()
  .refine((value) => Number.isFinite(value) && value >= -MAX_DB_HOURS && value <= MAX_DB_HOURS, {
    error: INVALID_REMAINING_HOURS_MESSAGE,
  });

function makeHoursValuesSchema(valueSchema: z.ZodType<number>) {
  return z.object({
    development: valueSchema.nullable(),
    strategy_design: valueSchema.nullable(),
    total: valueSchema.nullable(),
  });
}

/** One Hours triple: each value can be absent (null), meaning "no data". */
export const hoursWeekDataSchema = makeHoursValuesSchema(hoursValueSchema);
export type HoursValues = z.infer<typeof hoursWeekDataSchema>;
export type HoursWeekData = HoursValues;

/** widget_quarters row for one quarter. */
export const quarterDataSchema = makeHoursValuesSchema(dbHoursValueSchema);

/** widget_months row for one month: month hours plus the retainer values. */
export const monthDataSchema = makeHoursValuesSchema(dbHoursValueSchema).extend({
  retainerPurchased: dbHoursValueSchema.nullable(),
  additionalApproved: dbHoursValueSchema.nullable(),
  available: dbHoursValueSchema.nullable(),
  used: dbHoursValueSchema.nullable(),
  remaining: dbRemainingValueSchema.nullable(),
});
export type MonthData = z.infer<typeof monthDataSchema>;

/** widget_weeks.data for Status Updates: one array of items per section. */
export const statusWeekDataSchema = z.object({
  completed: z.array(z.string()),
  in_progress: z.array(z.string()),
  planned: z.array(z.string()),
});
export type StatusWeekData = z.infer<typeof statusWeekDataSchema>;

export interface WeeklyData {
  hours: HoursValues;
  month: MonthData;
  quarter: HoursValues;
  status: StatusWeekData;
}

export function emptyHoursData(): HoursValues {
  return { development: null, strategy_design: null, total: null };
}

export function emptyMonthData(): MonthData {
  return {
    development: null,
    strategy_design: null,
    total: null,
    retainerPurchased: null,
    additionalApproved: null,
    available: null,
    used: null,
    remaining: null,
  };
}

export function emptyQuarterData(): HoursValues {
  return { development: null, strategy_design: null, total: null };
}

export function emptyStatusData(): StatusWeekData {
  return { completed: [], in_progress: [], planned: [] };
}

export function emptyWeeklyData(): WeeklyData {
  return {
    hours: emptyHoursData(),
    month: emptyMonthData(),
    quarter: emptyQuarterData(),
    status: emptyStatusData(),
  };
}

/** Flat text fields submitted by the weekly data form. */
export interface WeeklyDataFormInput {
  hoursDevelopment: string;
  hoursStrategyDesign: string;
  hoursTotal: string;
  monthDevelopment: string;
  monthStrategyDesign: string;
  monthTotal: string;
  quarterDevelopment: string;
  quarterStrategyDesign: string;
  quarterTotal: string;
  retainerPurchased: string;
  additionalApproved: string;
  available: string;
  used: string;
  remaining: string;
  statusCompleted: string;
  statusInProgress: string;
  statusPlanned: string;
}

export const WEEKLY_DATA_FIELDS = [
  "hoursDevelopment",
  "hoursStrategyDesign",
  "hoursTotal",
  "monthDevelopment",
  "monthStrategyDesign",
  "monthTotal",
  "quarterDevelopment",
  "quarterStrategyDesign",
  "quarterTotal",
  "retainerPurchased",
  "additionalApproved",
  "available",
  "used",
  "remaining",
  "statusCompleted",
  "statusInProgress",
  "statusPlanned",
] as const;

export type WeeklyDataField = (typeof WEEKLY_DATA_FIELDS)[number];
export type WeeklyDataFieldErrors = Partial<Record<WeeklyDataField, string>>;

const DECIMAL_PATTERN = /^(-?)(?:(\d+)(?:\.(\d*))?|\.(\d+))$/;

interface DecimalParts {
  negative: boolean;
  integer: string;
  fraction: string;
}

function parseDecimalParts(raw: string): DecimalParts | null {
  const match = DECIMAL_PATTERN.exec(raw);
  if (!match) return null;
  return {
    negative: match[1] === "-",
    integer: match[2] ?? "0",
    fraction: match[3] ?? match[4] ?? "",
  };
}

interface DecimalFieldOptions {
  message: string;
  allowNegative?: boolean;
  maxDecimals?: number;
  max?: number;
}

function decimalFieldSchema(options: DecimalFieldOptions) {
  return z.string().transform((raw, ctx) => {
    const value = raw.trim();
    if (value === "") return null;

    const fail = () => {
      ctx.addIssue({ code: "custom", message: options.message });
      return z.NEVER;
    };

    const parts = parseDecimalParts(value);
    if (!parts) return fail();
    if (parts.negative && !options.allowNegative) return fail();
    if (options.maxDecimals !== undefined && parts.fraction.length > options.maxDecimals) {
      return fail();
    }

    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fail();
    if (options.allowNegative) {
      if (options.max !== undefined && (parsed < -options.max || parsed > options.max)) return fail();
    } else if (parsed < 0 || (options.max !== undefined && parsed > options.max)) {
      return fail();
    }
    return parsed === 0 ? 0 : parsed;
  });
}

const weeklyHoursFieldSchema = decimalFieldSchema({ message: INVALID_HOURS_MESSAGE });
const dbHoursFieldSchema = decimalFieldSchema({
  message: INVALID_DB_HOURS_MESSAGE,
  maxDecimals: 2,
  max: MAX_DB_HOURS,
});
const remainingFieldSchema = decimalFieldSchema({
  message: INVALID_REMAINING_HOURS_MESSAGE,
  allowNegative: true,
  maxDecimals: 2,
  max: MAX_DB_HOURS,
});

/** Splits a textarea into trimmed, non-empty lines (one item per line). */
export function parseStatusLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

const statusLinesFieldSchema = z.string().transform((raw, ctx) => {
  const lines = parseStatusLines(raw);
  for (const line of lines) {
    const linkError = validateStatusLine(line);
    if (linkError !== null) {
      ctx.addIssue({ code: "custom", message: linkError });
      return z.NEVER;
    }
  }
  return lines;
});

/** Form validation: blank hours become null, status textareas become string arrays. */
export const weeklyDataFormSchema = z.object({
  hoursDevelopment: weeklyHoursFieldSchema,
  hoursStrategyDesign: weeklyHoursFieldSchema,
  hoursTotal: weeklyHoursFieldSchema,
  monthDevelopment: dbHoursFieldSchema,
  monthStrategyDesign: dbHoursFieldSchema,
  monthTotal: dbHoursFieldSchema,
  quarterDevelopment: dbHoursFieldSchema,
  quarterStrategyDesign: dbHoursFieldSchema,
  quarterTotal: dbHoursFieldSchema,
  retainerPurchased: dbHoursFieldSchema,
  additionalApproved: dbHoursFieldSchema,
  available: dbHoursFieldSchema,
  used: dbHoursFieldSchema,
  remaining: remainingFieldSchema,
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

interface ScaledDecimal {
  value: bigint;
  scale: number;
}

/** Parses an already-validated non-negative decimal into exact scaled integer digits. */
function scaledDecimal(raw: string): ScaledDecimal {
  const value = raw.trim();
  if (value === "") return { value: 0n, scale: 0 };
  const parts = parseDecimalParts(value);
  if (!parts || parts.negative) throw new RangeError(`Invalid hours value: ${raw}`);
  const digits = `${parts.integer}${parts.fraction}`.replace(/^0+(?=\d)/, "");
  return { value: BigInt(digits === "" ? "0" : digits), scale: parts.fraction.length };
}

/** True when Development + Strategy & Design equals Total, using exact decimal arithmetic. */
export function hoursTotalMatches(development: string, strategyDesign: string, total: string): boolean {
  if (total.trim() === "") return true;
  const dev = scaledDecimal(development);
  const strategy = scaledDecimal(strategyDesign);
  const sum = scaledDecimal(total);
  const scale = Math.max(dev.scale, strategy.scale, sum.scale);
  const scaleUp = (decimal: ScaledDecimal) => decimal.value * 10n ** BigInt(scale - decimal.scale);
  return scaleUp(dev) + scaleUp(strategy) === scaleUp(sum);
}

const TOTAL_CHECKS = [
  ["hoursDevelopment", "hoursStrategyDesign", "hoursTotal"],
  ["monthDevelopment", "monthStrategyDesign", "monthTotal"],
  ["quarterDevelopment", "quarterStrategyDesign", "quarterTotal"],
] as const;

function hoursTotalErrors(raw: WeeklyDataFormInput): WeeklyDataFieldErrors {
  const errors: WeeklyDataFieldErrors = {};
  for (const [development, strategyDesign, total] of TOTAL_CHECKS) {
    if (!hoursTotalMatches(raw[development], raw[strategyDesign], raw[total])) {
      errors[total] = HOURS_TOTAL_MISMATCH_MESSAGE;
    }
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

export interface StoredWidgetMonth {
  development: unknown;
  strategy_design: unknown;
  total: unknown;
  retainerPurchased: unknown;
  additionalApproved: unknown;
  available: unknown;
  used: unknown;
  remaining: unknown;
}

export interface StoredWidgetQuarter {
  development: unknown;
  strategy_design: unknown;
  total: unknown;
}

export interface WeeklyDataDeps {
  now(): Date;
  getRows(dashboardId: string, weekStart: string): Promise<StoredWidgetWeek[]>;
  getMonthRow(dashboardId: string, month: string): Promise<StoredWidgetMonth | null>;
  getQuarterRow(dashboardId: string, quarter: string): Promise<StoredWidgetQuarter | null>;
  dashboardExists(dashboardId: string): Promise<boolean>;
  /** True when the dashboard already has a Status Updates row for the week. */
  hasStatusUpdate(dashboardId: string, weekStart: string): Promise<boolean>;
  /**
   * Writes the Hours week row, the optional Status Updates week row, the month row and the quarter
   * row in one atomic statement.
   */
  upsertWeeklyData(input: {
    dashboardId: string;
    weekStart: string;
    month: string;
    quarter: string;
    hours: HoursValues;
    monthData: MonthData;
    quarterData: HoursValues;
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
    async getMonthRow(dashboardId, month) {
      const rows = await getDb()
        .select({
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
        .where(and(eq(widgetMonths.dashboardId, dashboardId), eq(widgetMonths.month, month)))
        .limit(1);
      return rows[0] ?? null;
    },
    async getQuarterRow(dashboardId, quarter) {
      const rows = await getDb()
        .select({
          development: widgetQuarters.development,
          strategy_design: widgetQuarters.strategyDesign,
          total: widgetQuarters.total,
        })
        .from(widgetQuarters)
        .where(and(eq(widgetQuarters.dashboardId, dashboardId), eq(widgetQuarters.quarter, quarter)))
        .limit(1);
      return rows[0] ?? null;
    },
    async dashboardExists(dashboardId) {
      const rows = await getDb()
        .select({ id: dashboards.id })
        .from(dashboards)
        .where(eq(dashboards.id, dashboardId))
        .limit(1);
      return rows.length > 0;
    },
    async hasStatusUpdate(dashboardId, weekStart) {
      const rows = await getDb()
        .select({ id: widgetWeeks.id })
        .from(widgetWeeks)
        .where(
          and(
            eq(widgetWeeks.dashboardId, dashboardId),
            eq(widgetWeeks.widgetType, "status"),
            eq(widgetWeeks.weekStart, weekStart),
          ),
        )
        .limit(1);
      return rows.length > 0;
    },
    async upsertWeeklyData(input) {
      // The neon-http driver has no transactions, so all week and period rows go in one
      // data-modifying CTE statement; it is atomic, so everything is saved together. An absent
      // Status section writes no status row at all.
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
        )${statusCte}, month_row AS (
          INSERT INTO widget_months (
            dashboard_id, month, development, strategy_design, total,
            retainer_purchased, additional_approved, available, used, remaining
          )
          VALUES (
            ${input.dashboardId},
            ${input.month}::date,
            ${input.monthData.development},
            ${input.monthData.strategy_design},
            ${input.monthData.total},
            ${input.monthData.retainerPurchased},
            ${input.monthData.additionalApproved},
            ${input.monthData.available},
            ${input.monthData.used},
            ${input.monthData.remaining}
          )
          ON CONFLICT (dashboard_id, month)
          DO UPDATE SET
            development = excluded.development,
            strategy_design = excluded.strategy_design,
            total = excluded.total,
            retainer_purchased = excluded.retainer_purchased,
            additional_approved = excluded.additional_approved,
            available = excluded.available,
            used = excluded.used,
            remaining = excluded.remaining
          RETURNING id
        ), quarter_row AS (
          INSERT INTO widget_quarters (
            dashboard_id, quarter, development, strategy_design, total
          )
          VALUES (
            ${input.dashboardId},
            ${input.quarter}::date,
            ${input.quarterData.development},
            ${input.quarterData.strategy_design},
            ${input.quarterData.total}
          )
          ON CONFLICT (dashboard_id, quarter)
          DO UPDATE SET
            development = excluded.development,
            strategy_design = excluded.strategy_design,
            total = excluded.total
          RETURNING id
        )
        SELECT (SELECT count(*) FROM hours_row) + ${statusCount}
          + (SELECT count(*) FROM month_row) + (SELECT count(*) FROM quarter_row) AS written
      `);
    },
  };
}

function parseStoredHours(data: unknown): HoursValues {
  const parsed = hoursWeekDataSchema.safeParse(data);
  return parsed.success ? parsed.data : emptyHoursData();
}

function parseStoredMonth(row: StoredWidgetMonth): MonthData {
  const parsed = monthDataSchema.safeParse(row);
  return parsed.success ? parsed.data : emptyMonthData();
}

function parseStoredQuarter(row: StoredWidgetQuarter): HoursValues {
  const parsed = quarterDataSchema.safeParse(row);
  return parsed.success ? parsed.data : emptyQuarterData();
}

function parseStoredStatus(data: unknown): StatusWeekData {
  const parsed = statusWeekDataSchema.safeParse(data);
  return parsed.success ? parsed.data : emptyStatusData();
}

/**
 * Reads the Hours and Status Updates rows for a week plus the month and quarter rows that the
 * week's Monday falls in. Missing or malformed rows come back as empty data so a bad value never
 * breaks the page.
 */
export async function getWeeklyData(
  dashboardId: string,
  weekStart: string,
  deps: WeeklyDataDeps = defaultWeeklyDataDeps(),
): Promise<WeeklyData> {
  if (!isUuid(dashboardId) || !isWeekStart(weekStart)) return emptyWeeklyData();

  const month = monthOfWeek(weekStart);
  const quarter = quarterOfWeek(weekStart);
  const [rows, monthRow, quarterRow] = await Promise.all([
    deps.getRows(dashboardId, weekStart),
    deps.getMonthRow(dashboardId, month),
    deps.getQuarterRow(dashboardId, quarter),
  ]);
  const data = emptyWeeklyData();
  for (const row of rows) {
    if (row.widgetType === "hours") data.hours = parseStoredHours(row.data);
    else if (row.widgetType === "status") data.status = parseStoredStatus(row.data);
  }
  if (monthRow !== null) data.month = parseStoredMonth(monthRow);
  if (quarterRow !== null) data.quarter = parseStoredQuarter(quarterRow);
  return data;
}

export type WeeklyDataSaveResult =
  { ok: true; data: WeeklyData } | { ok: false; fieldErrors: WeeklyDataFieldErrors; error?: string };

/**
 * Validates all fields and the three Hours totals, checks the dashboard exists and writes the
 * week, month and quarter rows together. Empty hours fields are stored as null; empty status lines
 * are dropped. When all three Status fields are empty on a week with no status update yet, no
 * Status Updates row is written so Hours can be saved for that week. Emptying all three fields of
 * an existing status update is refused so a saved update is not silently erased.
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

  const totalErrors = hoursTotalErrors(raw);
  if (Object.keys(totalErrors).length > 0) {
    return { ok: false, fieldErrors: totalErrors };
  }

  if (!(await deps.dashboardExists(dashboardId))) {
    return { ok: false, fieldErrors: {}, error: WEEKLY_DASHBOARD_NOT_FOUND_MESSAGE };
  }

  const hours: HoursValues = {
    development: parsed.data.hoursDevelopment,
    strategy_design: parsed.data.hoursStrategyDesign,
    total: parsed.data.hoursTotal,
  };
  const monthData: MonthData = {
    development: parsed.data.monthDevelopment,
    strategy_design: parsed.data.monthStrategyDesign,
    total: parsed.data.monthTotal,
    retainerPurchased: parsed.data.retainerPurchased,
    additionalApproved: parsed.data.additionalApproved,
    available: parsed.data.available,
    used: parsed.data.used,
    remaining: parsed.data.remaining,
  };
  const quarterData: HoursValues = {
    development: parsed.data.quarterDevelopment,
    strategy_design: parsed.data.quarterStrategyDesign,
    total: parsed.data.quarterTotal,
  };
  const statusData: StatusWeekData = {
    completed: parsed.data.statusCompleted,
    in_progress: parsed.data.statusInProgress,
    planned: parsed.data.statusPlanned,
  };
  const hasStatus =
    statusData.completed.length > 0 || statusData.in_progress.length > 0 || statusData.planned.length > 0;
  if (!hasStatus && (await deps.hasStatusUpdate(dashboardId, weekStart))) {
    return {
      ok: false,
      fieldErrors: {
        statusCompleted: STATUS_REQUIRED_MESSAGE,
        statusInProgress: STATUS_REQUIRED_MESSAGE,
        statusPlanned: STATUS_REQUIRED_MESSAGE,
      },
    };
  }
  const status = hasStatus ? statusData : null;
  const month = monthOfWeek(weekStart);
  const quarter = quarterOfWeek(weekStart);

  await deps.upsertWeeklyData({
    dashboardId,
    weekStart,
    month,
    quarter,
    hours,
    monthData,
    quarterData,
    status,
    now: deps.now(),
  });
  return {
    ok: true,
    data: { hours, month: monthData, quarter: quarterData, status: status ?? emptyStatusData() },
  };
}
