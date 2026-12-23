// Report link list rules (docs/spec.md, "Reports & Documentation"): CRUD on the admin lists page
// and a newest-first list on the public dashboard. Report dates are YYYY-MM-DD strings. Ordering
// is by report date, then creation time, then id so no clock is read. Dependencies are injectable
// for unit tests without Neon.
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { dashboards, reportLinks } from "@/db/schema";
import { DASHBOARD_NOT_FOUND_MESSAGE } from "@/lib/dashboard-messages";
import { parseDateOnly } from "@/lib/weeks";

export const REPORT_LINK_TITLE_REQUIRED_MESSAGE = "Title is required.";
export const REPORT_LINK_URL_REQUIRED_MESSAGE = "URL is required.";
export const REPORT_LINK_REPORT_DATE_REQUIRED_MESSAGE = "Report date is required.";
export const REPORT_LINK_INVALID_DATE_MESSAGE = "Enter a valid date (YYYY-MM-DD).";
export const REPORT_LINK_NOT_FOUND_MESSAGE = "That report link no longer exists.";

export const REPORT_LINK_FIELDS = ["title", "url", "reportDate"] as const;
export type ReportLinkField = (typeof REPORT_LINK_FIELDS)[number];
export type ReportLinkFieldErrors = Partial<Record<ReportLinkField, string>>;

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

const requiredTextSchema = (message: string) =>
  z.string().transform((raw, ctx) => {
    const value = raw.trim();
    if (value === "") {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    }
    return value;
  });

const reportDateFieldSchema = z.string().transform((raw, ctx) => {
  const value = raw.trim();
  if (value === "") {
    ctx.addIssue({ code: "custom", message: REPORT_LINK_REPORT_DATE_REQUIRED_MESSAGE });
    return z.NEVER;
  }
  if (parseDateOnly(value) === null) {
    ctx.addIssue({ code: "custom", message: REPORT_LINK_INVALID_DATE_MESSAGE });
    return z.NEVER;
  }
  return value;
});

/** Shared shape for add and edit; title, URL and report date are required. Links are not validated. */
export const reportLinkFieldsSchema = z.object({
  title: requiredTextSchema(REPORT_LINK_TITLE_REQUIRED_MESSAGE),
  url: requiredTextSchema(REPORT_LINK_URL_REQUIRED_MESSAGE),
  reportDate: reportDateFieldSchema,
});

export type ReportLinkFields = z.output<typeof reportLinkFieldsSchema>;

export const createReportLinkSchema = reportLinkFieldsSchema;
export const updateReportLinkSchema = reportLinkFieldsSchema.extend({
  linkId: z.string().uuid(),
});

export const deleteReportLinkSchema = z.object({
  linkId: z.string().uuid(),
});

export interface ReportLinkRecord {
  id: string;
  dashboardId: string;
  title: string;
  url: string;
  reportDate: string;
  /** ISO timestamp, compared lexically to break same-date ties newest first. */
  createdAt: string;
}

export interface ReportLinksDeps {
  dashboardExists(dashboardId: string): Promise<boolean>;
  listReportLinks(dashboardId: string): Promise<ReportLinkRecord[]>;
  getReportLink(linkId: string): Promise<ReportLinkRecord | null>;
  insertReportLink(input: {
    dashboardId: string;
    title: string;
    url: string;
    reportDate: string;
  }): Promise<ReportLinkRecord>;
  updateReportLinkRow(input: {
    linkId: string;
    dashboardId: string;
    title: string;
    url: string;
    reportDate: string;
  }): Promise<boolean>;
  deleteReportLinkRow(linkId: string, dashboardId: string): Promise<boolean>;
}

function isReportLinkField(value: unknown): value is ReportLinkField {
  return typeof value === "string" && (REPORT_LINK_FIELDS as readonly string[]).includes(value);
}

function fieldErrorsFromZod(error: z.ZodError): ReportLinkFieldErrors {
  const errors: ReportLinkFieldErrors = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (isReportLinkField(field) && !errors[field]) errors[field] = issue.message;
  }
  return errors;
}

function isUuid(value: string): boolean {
  return z.uuid().safeParse(value).success;
}

function mapRow(row: {
  id: string;
  dashboardId: string;
  title: string;
  url: string;
  reportDate: string;
  createdAt: Date;
}): ReportLinkRecord {
  return {
    id: row.id,
    dashboardId: row.dashboardId,
    title: row.title,
    url: row.url,
    reportDate: row.reportDate,
    createdAt: row.createdAt.toISOString(),
  };
}

/** The real dependencies: Neon, read at call time. */
export function defaultReportLinksDeps(): ReportLinksDeps {
  return {
    async dashboardExists(dashboardId) {
      const rows = await getDb()
        .select({ id: dashboards.id })
        .from(dashboards)
        .where(eq(dashboards.id, dashboardId))
        .limit(1);
      return rows.length > 0;
    },
    async listReportLinks(dashboardId) {
      const rows = await getDb()
        .select({
          id: reportLinks.id,
          dashboardId: reportLinks.dashboardId,
          title: reportLinks.title,
          url: reportLinks.url,
          reportDate: reportLinks.reportDate,
          createdAt: reportLinks.createdAt,
        })
        .from(reportLinks)
        .where(eq(reportLinks.dashboardId, dashboardId))
        .orderBy(desc(reportLinks.reportDate), desc(reportLinks.createdAt), desc(reportLinks.id));
      return rows.map(mapRow);
    },
    async getReportLink(linkId) {
      const rows = await getDb()
        .select({
          id: reportLinks.id,
          dashboardId: reportLinks.dashboardId,
          title: reportLinks.title,
          url: reportLinks.url,
          reportDate: reportLinks.reportDate,
          createdAt: reportLinks.createdAt,
        })
        .from(reportLinks)
        .where(eq(reportLinks.id, linkId))
        .limit(1);
      return rows[0] ? mapRow(rows[0]) : null;
    },
    async insertReportLink(input) {
      const rows = await getDb()
        .insert(reportLinks)
        .values({
          dashboardId: input.dashboardId,
          title: input.title,
          url: input.url,
          reportDate: input.reportDate,
        })
        .returning({
          id: reportLinks.id,
          dashboardId: reportLinks.dashboardId,
          title: reportLinks.title,
          url: reportLinks.url,
          reportDate: reportLinks.reportDate,
          createdAt: reportLinks.createdAt,
        });
      const inserted = rows[0];
      if (!inserted) throw new Error("Inserting a report link returned no row.");
      return mapRow(inserted);
    },
    async updateReportLinkRow(input) {
      const updated = await getDb()
        .update(reportLinks)
        .set({
          title: input.title,
          url: input.url,
          reportDate: input.reportDate,
        })
        .where(and(eq(reportLinks.id, input.linkId), eq(reportLinks.dashboardId, input.dashboardId)))
        .returning({ id: reportLinks.id });
      return updated.length > 0;
    },
    async deleteReportLinkRow(linkId, dashboardId) {
      const deleted = await getDb()
        .delete(reportLinks)
        .where(and(eq(reportLinks.id, linkId), eq(reportLinks.dashboardId, dashboardId)))
        .returning({ id: reportLinks.id });
      return deleted.length > 0;
    },
  };
}

function compareNewestFirst(a: string, b: string): number {
  return a < b ? 1 : a > b ? -1 : 0;
}

/** Newest first: report date descending, then creation time descending, then id descending. */
export function sortReportLinksNewestFirst(links: readonly ReportLinkRecord[]): ReportLinkRecord[] {
  return [...links].sort(
    (a, b) =>
      compareNewestFirst(a.reportDate, b.reportDate) ||
      compareNewestFirst(a.createdAt, b.createdAt) ||
      compareNewestFirst(a.id, b.id),
  );
}

/** Formats a YYYY-MM-DD report date for display, for example "November 30, 2026". */
export function formatReportDate(value: string): string {
  const date = parseDateOnly(value);
  if (!date) return value;
  return `${FULL_MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

export async function listReportLinksForDashboard(
  dashboardId: string,
  deps: ReportLinksDeps = defaultReportLinksDeps(),
): Promise<ReportLinkRecord[]> {
  if (!isUuid(dashboardId)) return [];
  const links = await deps.listReportLinks(dashboardId);
  return sortReportLinksNewestFirst(links);
}

export type CreateReportLinkResult =
  { ok: true; link: ReportLinkRecord } | { ok: false; fieldErrors: ReportLinkFieldErrors; error?: string };

export async function createReportLink(
  dashboardId: string,
  raw: { title: string; url: string; reportDate: string },
  deps: ReportLinksDeps = defaultReportLinksDeps(),
): Promise<CreateReportLinkResult> {
  if (!isUuid(dashboardId)) {
    return { ok: false, fieldErrors: {}, error: DASHBOARD_NOT_FOUND_MESSAGE };
  }
  if (!(await deps.dashboardExists(dashboardId))) {
    return { ok: false, fieldErrors: {}, error: DASHBOARD_NOT_FOUND_MESSAGE };
  }

  const parsed = createReportLinkSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFromZod(parsed.error) };
  }

  const link = await deps.insertReportLink({
    dashboardId,
    title: parsed.data.title,
    url: parsed.data.url,
    reportDate: parsed.data.reportDate,
  });
  return { ok: true, link };
}

export type UpdateReportLinkResult =
  { ok: true; link: ReportLinkRecord } | { ok: false; fieldErrors: ReportLinkFieldErrors; error?: string };

export async function updateReportLink(
  dashboardId: string,
  raw: { linkId: string; title: string; url: string; reportDate: string },
  deps: ReportLinksDeps = defaultReportLinksDeps(),
): Promise<UpdateReportLinkResult> {
  if (!isUuid(dashboardId)) {
    return { ok: false, fieldErrors: {}, error: DASHBOARD_NOT_FOUND_MESSAGE };
  }

  const parsed = updateReportLinkSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors = fieldErrorsFromZod(parsed.error);
    // An invalid linkId is not a form field; refuse it the same way as a missing row.
    if (!fieldErrors.title && !fieldErrors.url && !fieldErrors.reportDate) {
      return { ok: false, fieldErrors: {}, error: REPORT_LINK_NOT_FOUND_MESSAGE };
    }
    return { ok: false, fieldErrors };
  }

  const existing = await deps.getReportLink(parsed.data.linkId);
  if (!existing || existing.dashboardId !== dashboardId) {
    return { ok: false, fieldErrors: {}, error: REPORT_LINK_NOT_FOUND_MESSAGE };
  }

  const updated = await deps.updateReportLinkRow({
    linkId: parsed.data.linkId,
    dashboardId,
    title: parsed.data.title,
    url: parsed.data.url,
    reportDate: parsed.data.reportDate,
  });
  if (!updated) {
    return { ok: false, fieldErrors: {}, error: REPORT_LINK_NOT_FOUND_MESSAGE };
  }

  return {
    ok: true,
    link: {
      id: parsed.data.linkId,
      dashboardId,
      title: parsed.data.title,
      url: parsed.data.url,
      reportDate: parsed.data.reportDate,
      createdAt: existing.createdAt,
    },
  };
}

export type DeleteReportLinkResult = { ok: true } | { ok: false; error: string };

export async function deleteReportLink(
  dashboardId: string,
  linkId: string,
  deps: ReportLinksDeps = defaultReportLinksDeps(),
): Promise<DeleteReportLinkResult> {
  if (!isUuid(dashboardId)) {
    return { ok: false, error: REPORT_LINK_NOT_FOUND_MESSAGE };
  }
  const parsed = deleteReportLinkSchema.safeParse({ linkId });
  if (!parsed.success) {
    return { ok: false, error: REPORT_LINK_NOT_FOUND_MESSAGE };
  }

  const existing = await deps.getReportLink(parsed.data.linkId);
  if (!existing || existing.dashboardId !== dashboardId) {
    return { ok: false, error: REPORT_LINK_NOT_FOUND_MESSAGE };
  }

  const deleted = await deps.deleteReportLinkRow(parsed.data.linkId, dashboardId);
  if (!deleted) return { ok: false, error: REPORT_LINK_NOT_FOUND_MESSAGE };

  return { ok: true };
}
