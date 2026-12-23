// Release list rules (docs/spec.md, "Releases"): CRUD on the admin lists page and Upcoming,
// In Progress and Completed groups on the public dashboard. "Today" is passed in as a YYYY-MM-DD
// date in Eastern Time; grouping itself never reads the clock or UTC date. Dependencies are
// injectable for unit tests without Neon.
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { dashboards, releases } from "@/db/schema";
import { DASHBOARD_NOT_FOUND_MESSAGE } from "@/lib/dashboard-messages";
import { isHttpOrHttpsUrl } from "@/lib/status-lines";
import { parseDateOnly } from "@/lib/weeks";

export const RELEASE_WEBSITE_REQUIRED_MESSAGE = "Website is required.";
export const RELEASE_INVALID_WEBSITE_MESSAGE = "Enter a valid http or https URL.";
export const RELEASE_DATE_REQUIRED_MESSAGE = "Date is required.";
export const RELEASE_INVALID_DATE_MESSAGE = "Enter a valid date (YYYY-MM-DD).";
export const RELEASE_DESCRIPTION_REQUIRED_MESSAGE = "Description is required.";
export const RELEASE_NOT_FOUND_MESSAGE = "That release no longer exists.";

export const RELEASE_FIELDS = ["website", "releaseDate", "description"] as const;
export type ReleaseField = (typeof RELEASE_FIELDS)[number];
export type ReleaseFieldErrors = Partial<Record<ReleaseField, string>>;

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

const websiteFieldSchema = z.string().transform((raw, ctx) => {
  const value = raw.trim();
  if (value === "") {
    ctx.addIssue({ code: "custom", message: RELEASE_WEBSITE_REQUIRED_MESSAGE });
    return z.NEVER;
  }
  if (!isHttpOrHttpsUrl(value)) {
    ctx.addIssue({ code: "custom", message: RELEASE_INVALID_WEBSITE_MESSAGE });
    return z.NEVER;
  }
  return value;
});

const releaseDateFieldSchema = z.string().transform((raw, ctx) => {
  const value = raw.trim();
  if (value === "") {
    ctx.addIssue({ code: "custom", message: RELEASE_DATE_REQUIRED_MESSAGE });
    return z.NEVER;
  }
  if (parseDateOnly(value) === null) {
    ctx.addIssue({ code: "custom", message: RELEASE_INVALID_DATE_MESSAGE });
    return z.NEVER;
  }
  return value;
});

/** Shared shape for add and edit; all three fields are required. */
export const releaseFieldsSchema = z.object({
  website: websiteFieldSchema,
  releaseDate: releaseDateFieldSchema,
  description: requiredTextSchema(RELEASE_DESCRIPTION_REQUIRED_MESSAGE),
});

export type ReleaseFields = z.output<typeof releaseFieldsSchema>;

export const createReleaseSchema = releaseFieldsSchema;
export const updateReleaseSchema = releaseFieldsSchema.extend({
  releaseId: z.string().uuid(),
});

export const deleteReleaseSchema = z.object({
  releaseId: z.string().uuid(),
});

export interface ReleaseRecord {
  id: string;
  dashboardId: string;
  website: string;
  releaseDate: string;
  description: string;
}

export interface PartitionedReleases {
  upcoming: ReleaseRecord[];
  inProgress: ReleaseRecord[];
  completed: ReleaseRecord[];
}

export interface ReleasesDeps {
  dashboardExists(dashboardId: string): Promise<boolean>;
  listReleases(dashboardId: string): Promise<ReleaseRecord[]>;
  getRelease(releaseId: string): Promise<ReleaseRecord | null>;
  insertRelease(input: {
    dashboardId: string;
    website: string;
    releaseDate: string;
    description: string;
  }): Promise<ReleaseRecord>;
  updateReleaseRow(input: {
    releaseId: string;
    dashboardId: string;
    website: string;
    releaseDate: string;
    description: string;
  }): Promise<boolean>;
  deleteReleaseRow(releaseId: string, dashboardId: string): Promise<boolean>;
}

function isReleaseField(value: unknown): value is ReleaseField {
  return typeof value === "string" && (RELEASE_FIELDS as readonly string[]).includes(value);
}

function fieldErrorsFromZod(error: z.ZodError): ReleaseFieldErrors {
  const errors: ReleaseFieldErrors = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (isReleaseField(field) && !errors[field]) errors[field] = issue.message;
  }
  return errors;
}

function isUuid(value: string): boolean {
  return z.uuid().safeParse(value).success;
}

function mapRow(row: {
  id: string;
  dashboardId: string;
  website: string;
  releaseDate: string;
  description: string;
}): ReleaseRecord {
  return {
    id: row.id,
    dashboardId: row.dashboardId,
    website: row.website,
    releaseDate: row.releaseDate,
    description: row.description,
  };
}

/** The real dependencies: Neon, read at call time. */
export function defaultReleasesDeps(): ReleasesDeps {
  return {
    async dashboardExists(dashboardId) {
      const rows = await getDb()
        .select({ id: dashboards.id })
        .from(dashboards)
        .where(eq(dashboards.id, dashboardId))
        .limit(1);
      return rows.length > 0;
    },
    async listReleases(dashboardId) {
      const rows = await getDb()
        .select({
          id: releases.id,
          dashboardId: releases.dashboardId,
          website: releases.website,
          releaseDate: releases.releaseDate,
          description: releases.description,
        })
        .from(releases)
        .where(eq(releases.dashboardId, dashboardId))
        .orderBy(desc(releases.releaseDate));
      return rows.map(mapRow);
    },
    async getRelease(releaseId) {
      const rows = await getDb()
        .select({
          id: releases.id,
          dashboardId: releases.dashboardId,
          website: releases.website,
          releaseDate: releases.releaseDate,
          description: releases.description,
        })
        .from(releases)
        .where(eq(releases.id, releaseId))
        .limit(1);
      return rows[0] ? mapRow(rows[0]) : null;
    },
    async insertRelease(input) {
      const rows = await getDb()
        .insert(releases)
        .values({
          dashboardId: input.dashboardId,
          website: input.website,
          releaseDate: input.releaseDate,
          description: input.description,
        })
        .returning({
          id: releases.id,
          dashboardId: releases.dashboardId,
          website: releases.website,
          releaseDate: releases.releaseDate,
          description: releases.description,
        });
      const inserted = rows[0];
      if (!inserted) throw new Error("Inserting a release returned no row.");
      return mapRow(inserted);
    },
    async updateReleaseRow(input) {
      const updated = await getDb()
        .update(releases)
        .set({
          website: input.website,
          releaseDate: input.releaseDate,
          description: input.description,
        })
        .where(and(eq(releases.id, input.releaseId), eq(releases.dashboardId, input.dashboardId)))
        .returning({ id: releases.id });
      return updated.length > 0;
    },
    async deleteReleaseRow(releaseId, dashboardId) {
      const deleted = await getDb()
        .delete(releases)
        .where(and(eq(releases.id, releaseId), eq(releases.dashboardId, dashboardId)))
        .returning({ id: releases.id });
      return deleted.length > 0;
    },
  };
}

function compareIds(a: ReleaseRecord, b: ReleaseRecord): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Splits releases into Upcoming (after today, earliest first), In Progress (dated today) and
 * Completed (before today, latest first). `todayEastern` is a YYYY-MM-DD string in Eastern Time;
 * same-day entries use the release id as a stable tie-breaker so edits do not jump rows around.
 */
export function partitionReleases(
  releasesList: readonly ReleaseRecord[],
  todayEastern: string,
): PartitionedReleases {
  const upcoming: ReleaseRecord[] = [];
  const inProgress: ReleaseRecord[] = [];
  const completed: ReleaseRecord[] = [];

  for (const release of releasesList) {
    if (release.releaseDate > todayEastern) upcoming.push(release);
    else if (release.releaseDate === todayEastern) inProgress.push(release);
    else completed.push(release);
  }

  upcoming.sort(
    (a, b) =>
      (a.releaseDate < b.releaseDate ? -1 : a.releaseDate > b.releaseDate ? 1 : 0) || compareIds(a, b),
  );
  inProgress.sort(compareIds);
  completed.sort(
    (a, b) =>
      (a.releaseDate > b.releaseDate ? -1 : a.releaseDate < b.releaseDate ? 1 : 0) || compareIds(a, b),
  );

  return { upcoming, inProgress, completed };
}

/** Formats a YYYY-MM-DD release date for display, for example "January 12, 2027". */
export function formatReleaseDate(value: string): string {
  const date = parseDateOnly(value);
  if (!date) return value;
  return `${FULL_MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

export async function listReleasesForDashboard(
  dashboardId: string,
  deps: ReleasesDeps = defaultReleasesDeps(),
): Promise<ReleaseRecord[]> {
  if (!isUuid(dashboardId)) return [];
  return deps.listReleases(dashboardId);
}

export type CreateReleaseResult =
  { ok: true; release: ReleaseRecord } | { ok: false; fieldErrors: ReleaseFieldErrors; error?: string };

export async function createRelease(
  dashboardId: string,
  raw: { website: string; releaseDate: string; description: string },
  deps: ReleasesDeps = defaultReleasesDeps(),
): Promise<CreateReleaseResult> {
  if (!isUuid(dashboardId)) {
    return { ok: false, fieldErrors: {}, error: DASHBOARD_NOT_FOUND_MESSAGE };
  }
  if (!(await deps.dashboardExists(dashboardId))) {
    return { ok: false, fieldErrors: {}, error: DASHBOARD_NOT_FOUND_MESSAGE };
  }

  const parsed = createReleaseSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFromZod(parsed.error) };
  }

  const release = await deps.insertRelease({
    dashboardId,
    website: parsed.data.website,
    releaseDate: parsed.data.releaseDate,
    description: parsed.data.description,
  });
  return { ok: true, release };
}

export type UpdateReleaseResult =
  { ok: true; release: ReleaseRecord } | { ok: false; fieldErrors: ReleaseFieldErrors; error?: string };

export async function updateRelease(
  dashboardId: string,
  raw: { releaseId: string; website: string; releaseDate: string; description: string },
  deps: ReleasesDeps = defaultReleasesDeps(),
): Promise<UpdateReleaseResult> {
  if (!isUuid(dashboardId)) {
    return { ok: false, fieldErrors: {}, error: DASHBOARD_NOT_FOUND_MESSAGE };
  }

  const parsed = updateReleaseSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors = fieldErrorsFromZod(parsed.error);
    // An invalid releaseId is not a form field; refuse it the same way as a missing row.
    if (!fieldErrors.website && !fieldErrors.releaseDate && !fieldErrors.description) {
      return { ok: false, fieldErrors: {}, error: RELEASE_NOT_FOUND_MESSAGE };
    }
    return { ok: false, fieldErrors };
  }

  const existing = await deps.getRelease(parsed.data.releaseId);
  if (!existing || existing.dashboardId !== dashboardId) {
    return { ok: false, fieldErrors: {}, error: RELEASE_NOT_FOUND_MESSAGE };
  }

  const updated = await deps.updateReleaseRow({
    releaseId: parsed.data.releaseId,
    dashboardId,
    website: parsed.data.website,
    releaseDate: parsed.data.releaseDate,
    description: parsed.data.description,
  });
  if (!updated) {
    return { ok: false, fieldErrors: {}, error: RELEASE_NOT_FOUND_MESSAGE };
  }

  return {
    ok: true,
    release: {
      id: parsed.data.releaseId,
      dashboardId,
      website: parsed.data.website,
      releaseDate: parsed.data.releaseDate,
      description: parsed.data.description,
    },
  };
}

export type DeleteReleaseResult = { ok: true } | { ok: false; error: string };

export async function deleteRelease(
  dashboardId: string,
  releaseId: string,
  deps: ReleasesDeps = defaultReleasesDeps(),
): Promise<DeleteReleaseResult> {
  if (!isUuid(dashboardId)) {
    return { ok: false, error: RELEASE_NOT_FOUND_MESSAGE };
  }
  const parsed = deleteReleaseSchema.safeParse({ releaseId });
  if (!parsed.success) {
    return { ok: false, error: RELEASE_NOT_FOUND_MESSAGE };
  }

  const existing = await deps.getRelease(parsed.data.releaseId);
  if (!existing || existing.dashboardId !== dashboardId) {
    return { ok: false, error: RELEASE_NOT_FOUND_MESSAGE };
  }

  const deleted = await deps.deleteReleaseRow(parsed.data.releaseId, dashboardId);
  if (!deleted) return { ok: false, error: RELEASE_NOT_FOUND_MESSAGE };

  return { ok: true };
}
