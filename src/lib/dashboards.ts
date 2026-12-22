// Dashboard management rules (docs/spec.md, "Admin area > Dashboards" and "Admin area > Widgets"):
// listing, creating, editing, publishing, widget switches, published lookup and deleting. The
// dependencies are injectable so the rules can be unit-tested without Neon.
import { and, arrayContains, arrayOverlaps, asc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { dashboards } from "@/db/schema";
import {
  CLIENT_NAME_REQUIRED_MESSAGE,
  DASHBOARD_NAME_REQUIRED_MESSAGE,
  DASHBOARD_NOT_FOUND_MESSAGE,
  DASHBOARD_TEXT_TOO_LONG_MESSAGE,
  DOMAIN_TAKEN_MESSAGE,
  INVALID_ALLOWED_DOMAIN_MESSAGE,
  INVALID_DASHBOARD_DOMAIN_MESSAGE,
  INVALID_DASHBOARD_SETTINGS_MESSAGE,
  INVALID_LOGO_URL_MESSAGE,
  INVALID_SLUG_MESSAGE,
  SLUG_TAKEN_MESSAGE,
} from "@/lib/dashboard-messages";
import { canonicalWidgets, WIDGET_KEYS, type WidgetKey } from "@/lib/widgets";

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Domains such as organogenesis.com; no @, no scheme, no path, at least one dot. */
const DOMAIN_PATTERN =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

const MAX_TEXT_LENGTH = 200;
const MAX_SLUG_LENGTH = 100;

function requiredTextSchema(requiredMessage: string) {
  return z
    .string()
    .transform((value) => value.trim())
    .pipe(
      z
        .string()
        .min(1, { error: requiredMessage })
        .max(MAX_TEXT_LENGTH, { error: DASHBOARD_TEXT_TOO_LONG_MESSAGE }),
    );
}

/** A URL slug: trimmed, lower-cased and URL-safe (lowercase letters, digits and single hyphens). */
export const dashboardSlugSchema = z
  .string()
  .transform((value) => value.trim().toLowerCase())
  .pipe(
    z
      .string()
      .min(1, { error: INVALID_SLUG_MESSAGE })
      .max(MAX_SLUG_LENGTH, { error: INVALID_SLUG_MESSAGE })
      .regex(SLUG_PATTERN, { error: INVALID_SLUG_MESSAGE }),
  );

/** Parses a comma/whitespace-separated domain list. Returns null when any token is invalid. */
function parseDomainList(raw: string): string[] | null {
  const tokens = raw
    .split(/[\s,]+/)
    .map((token) => token.trim())
    .filter(Boolean);

  const result: string[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    const domain = token.toLowerCase().replace(/^@+/, "");
    if (!DOMAIN_PATTERN.test(domain)) return null;
    if (!seen.has(domain)) {
      seen.add(domain);
      result.push(domain);
    }
  }

  return result;
}

/** Parses allowed viewer domains from textarea/input text. Returns null when any token is invalid. */
export function parseAllowedDomains(raw: string): string[] | null {
  return parseDomainList(raw);
}

/** Parses a dashboard's own domains from textarea/input text. Returns null when any token is invalid. */
export function parseDashboardDomains(raw: string): string[] | null {
  return parseDomainList(raw);
}

/** Normalises a request host (lower-case, no port, no trailing dot) for domain matching. */
export function normalizeRequestHost(rawHost: string): string {
  return rawHost.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.+$/, "");
}

function isValidLogoUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.length > 0;
  } catch {
    return false;
  }
}

const allowedDomainsFieldSchema = z.string().transform((raw, ctx) => {
  const domains = parseAllowedDomains(raw);
  if (domains === null) {
    ctx.addIssue({ code: "custom", message: INVALID_ALLOWED_DOMAIN_MESSAGE });
    return z.NEVER;
  }
  return domains;
});

const domainsFieldSchema = z.string().transform((raw, ctx) => {
  const domains = parseDashboardDomains(raw);
  if (domains === null) {
    ctx.addIssue({ code: "custom", message: INVALID_DASHBOARD_DOMAIN_MESSAGE });
    return z.NEVER;
  }
  return domains;
});

const logoUrlFieldSchema = z.string().transform((raw, ctx) => {
  const value = raw.trim();
  if (value === "") return null;
  if (!isValidLogoUrl(value)) {
    ctx.addIssue({ code: "custom", message: INVALID_LOGO_URL_MESSAGE });
    return z.NEVER;
  }
  return value;
});

export const dashboardDetailsSchema = z.object({
  name: requiredTextSchema(DASHBOARD_NAME_REQUIRED_MESSAGE),
  clientName: requiredTextSchema(CLIENT_NAME_REQUIRED_MESSAGE),
  slug: dashboardSlugSchema,
  domains: domainsFieldSchema,
  allowedDomains: allowedDomainsFieldSchema,
  logoUrl: logoUrlFieldSchema,
});

export type DashboardFormInput = z.input<typeof dashboardDetailsSchema>;
export type DashboardDetails = z.output<typeof dashboardDetailsSchema>;

export const dashboardSettingsSchema = z.object({
  published: z.boolean(),
  enabledWidgets: z.array(z.enum(WIDGET_KEYS)).transform((keys) => canonicalWidgets(keys)),
});

export type DashboardSettingsInput = {
  published: boolean;
  enabledWidgets: readonly string[];
};
export type DashboardSettings = z.output<typeof dashboardSettingsSchema>;

export type DashboardField = "name" | "clientName" | "slug" | "domains" | "allowedDomains" | "logoUrl";
export type DashboardFieldErrors = Partial<Record<DashboardField, string>>;

const DASHBOARD_FIELDS: readonly DashboardField[] = [
  "name",
  "clientName",
  "slug",
  "domains",
  "allowedDomains",
  "logoUrl",
];

function isDashboardField(value: unknown): value is DashboardField {
  return typeof value === "string" && (DASHBOARD_FIELDS as readonly string[]).includes(value);
}

function fieldErrorsFromZod(error: z.ZodError): DashboardFieldErrors {
  const errors: DashboardFieldErrors = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (isDashboardField(field) && !errors[field]) errors[field] = issue.message;
  }
  return errors;
}

export interface DashboardRecord {
  id: string;
  slug: string;
  name: string;
  clientName: string;
  logoUrl: string | null;
  domains: string[];
  allowedDomains: string[];
  published: boolean;
  enabledWidgets: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface DashboardListItem {
  id: string;
  slug: string;
  name: string;
  clientName: string;
  published: boolean;
  updatedAt: Date;
}

export interface DashboardsDeps {
  now(): Date;
  listDashboards(): Promise<DashboardListItem[]>;
  getById(id: string): Promise<DashboardRecord | null>;
  getBySlug(slug: string): Promise<DashboardRecord | null>;
  /** Finds the dashboard whose domains array contains the (already normalised) host. */
  getByDomain(host: string): Promise<DashboardRecord | null>;
  /** Whether a dashboard other than excludeId already uses the (already normalised) slug. */
  slugExists(slug: string, excludeId: string | null): Promise<boolean>;
  /** Whether a dashboard other than excludeId already uses any of the (already normalised) domains. */
  domainsTaken(domains: string[], excludeId: string | null): Promise<boolean>;
  insertDashboard(input: {
    name: string;
    clientName: string;
    slug: string;
    allowedDomains: string[];
    logoUrl: string | null;
    domains: string[];
    published: boolean;
    enabledWidgets: WidgetKey[];
    now: Date;
  }): Promise<{ id: string }>;
  updateDetails(input: {
    id: string;
    name: string;
    clientName: string;
    slug: string;
    allowedDomains: string[];
    logoUrl: string | null;
    domains: string[];
    now: Date;
  }): Promise<boolean>;
  updateSettings(input: {
    id: string;
    published: boolean;
    enabledWidgets: WidgetKey[];
    now: Date;
  }): Promise<boolean>;
  deleteDashboard(id: string): Promise<boolean>;
}

const dashboardColumns = {
  id: dashboards.id,
  slug: dashboards.slug,
  name: dashboards.name,
  clientName: dashboards.clientName,
  logoUrl: dashboards.logoUrl,
  domains: dashboards.domains,
  allowedDomains: dashboards.allowedDomains,
  published: dashboards.published,
  enabledWidgets: dashboards.enabledWidgets,
  createdAt: dashboards.createdAt,
  updatedAt: dashboards.updatedAt,
};

/** The real dependencies: Neon and the wall clock, read at call time. */
export function defaultDashboardsDeps(): DashboardsDeps {
  return {
    now: () => new Date(),
    async listDashboards() {
      return getDb()
        .select({
          id: dashboards.id,
          slug: dashboards.slug,
          name: dashboards.name,
          clientName: dashboards.clientName,
          published: dashboards.published,
          updatedAt: dashboards.updatedAt,
        })
        .from(dashboards)
        .orderBy(asc(dashboards.name), asc(dashboards.slug));
    },
    async getById(id) {
      const rows = await getDb()
        .select(dashboardColumns)
        .from(dashboards)
        .where(eq(dashboards.id, id))
        .limit(1);
      return rows[0] ?? null;
    },
    async getBySlug(slug) {
      const rows = await getDb()
        .select(dashboardColumns)
        .from(dashboards)
        .where(eq(dashboards.slug, slug))
        .limit(1);
      return rows[0] ?? null;
    },
    async getByDomain(host) {
      const rows = await getDb()
        .select(dashboardColumns)
        .from(dashboards)
        .where(arrayContains(dashboards.domains, [host]))
        .limit(1);
      return rows[0] ?? null;
    },
    async slugExists(slug, excludeId) {
      const condition = excludeId
        ? and(eq(dashboards.slug, slug), ne(dashboards.id, excludeId))
        : eq(dashboards.slug, slug);
      const rows = await getDb().select({ id: dashboards.id }).from(dashboards).where(condition).limit(1);
      return rows.length > 0;
    },
    async domainsTaken(domains, excludeId) {
      if (domains.length === 0) return false;
      const overlap = arrayOverlaps(dashboards.domains, domains);
      const condition = excludeId ? and(overlap, ne(dashboards.id, excludeId)) : overlap;
      const rows = await getDb().select({ id: dashboards.id }).from(dashboards).where(condition).limit(1);
      return rows.length > 0;
    },
    async insertDashboard(input) {
      const rows = await getDb()
        .insert(dashboards)
        .values({
          name: input.name,
          clientName: input.clientName,
          slug: input.slug,
          logoUrl: input.logoUrl,
          domains: input.domains,
          allowedDomains: input.allowedDomains,
          published: input.published,
          enabledWidgets: input.enabledWidgets,
          createdAt: input.now,
          updatedAt: input.now,
        })
        .returning({ id: dashboards.id });
      const inserted = rows[0];
      if (!inserted) throw new Error("Inserting a dashboard returned no row.");
      return { id: inserted.id };
    },
    async updateDetails(input) {
      const rows = await getDb()
        .update(dashboards)
        .set({
          name: input.name,
          clientName: input.clientName,
          slug: input.slug,
          logoUrl: input.logoUrl,
          domains: input.domains,
          allowedDomains: input.allowedDomains,
          updatedAt: input.now,
        })
        .where(eq(dashboards.id, input.id))
        .returning({ id: dashboards.id });
      return rows.length > 0;
    },
    async updateSettings(input) {
      const rows = await getDb()
        .update(dashboards)
        .set({
          published: input.published,
          enabledWidgets: input.enabledWidgets,
          updatedAt: input.now,
        })
        .where(eq(dashboards.id, input.id))
        .returning({ id: dashboards.id });
      return rows.length > 0;
    },
    async deleteDashboard(id) {
      const rows = await getDb()
        .delete(dashboards)
        .where(eq(dashboards.id, id))
        .returning({ id: dashboards.id });
      return rows.length > 0;
    },
  };
}

function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 3 && typeof current === "object" && current !== null; depth += 1) {
    if ((current as { code?: unknown }).code === "23505") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

function isUuid(value: string): boolean {
  return z.uuid().safeParse(value).success;
}

export type DashboardSaveResult =
  | { ok: true; id: string; slug: string; details: DashboardDetails }
  | { ok: false; fieldErrors: DashboardFieldErrors; error?: string };

export type DashboardSimpleResult = { ok: true } | { ok: false; error: string };

/** Lists dashboards sorted by name, then slug, so the order is deterministic. */
export async function listDashboards(
  deps: DashboardsDeps = defaultDashboardsDeps(),
): Promise<DashboardListItem[]> {
  const rows = await deps.listDashboards();
  return [...rows].sort((a, b) => {
    if (a.name !== b.name) return a.name < b.name ? -1 : 1;
    if (a.slug !== b.slug) return a.slug < b.slug ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export async function getDashboardById(
  id: string,
  deps: DashboardsDeps = defaultDashboardsDeps(),
): Promise<DashboardRecord | null> {
  if (!isUuid(id)) return null;
  return deps.getById(id);
}

/** Looks up a dashboard by slug (trimmed and lower-cased); null when the slug is invalid or unknown. */
export async function getDashboardBySlug(
  rawSlug: string,
  deps: DashboardsDeps = defaultDashboardsDeps(),
): Promise<DashboardRecord | null> {
  const parsed = dashboardSlugSchema.safeParse(rawSlug);
  if (!parsed.success) return null;
  return deps.getBySlug(parsed.data);
}

/** Looks up a published dashboard for viewers; unpublished and unknown slugs return null. */
export async function getPublishedDashboardBySlug(
  rawSlug: string,
  deps: DashboardsDeps = defaultDashboardsDeps(),
): Promise<DashboardRecord | null> {
  const dashboard = await getDashboardBySlug(rawSlug, deps);
  if (!dashboard?.published) return null;
  return dashboard;
}

/**
 * Looks up the dashboard mapped to a request host. The host is normalised (lower-case, no port or
 * trailing dot) and validated like a saved domain. Unpublished dashboards are returned too so the
 * public page can show the admin preview or "not available" exactly as it does for /d/[slug].
 */
export async function getDashboardByDomain(
  rawHost: string,
  deps: DashboardsDeps = defaultDashboardsDeps(),
): Promise<DashboardRecord | null> {
  const host = normalizeRequestHost(rawHost);
  if (!DOMAIN_PATTERN.test(host)) return null;
  return deps.getByDomain(host);
}

/**
 * Creates a dashboard: slug is normalised and unique, own domains are normalised and unique across
 * dashboards, allowed viewer domains are stored lower-case without @, and new dashboards start
 * unpublished with all four widgets switched on in fixed order.
 */
export async function createDashboard(
  raw: DashboardFormInput,
  deps: DashboardsDeps = defaultDashboardsDeps(),
): Promise<DashboardSaveResult> {
  const parsed = dashboardDetailsSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFromZod(parsed.error) };

  const details = parsed.data;
  const fieldErrors: DashboardFieldErrors = {};
  if (await deps.slugExists(details.slug, null)) fieldErrors.slug = SLUG_TAKEN_MESSAGE;
  if (details.domains.length > 0 && (await deps.domainsTaken(details.domains, null))) {
    fieldErrors.domains = DOMAIN_TAKEN_MESSAGE;
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const now = deps.now();
  try {
    const { id } = await deps.insertDashboard({
      ...details,
      published: false,
      enabledWidgets: [...WIDGET_KEYS],
      now,
    });
    return { ok: true, id, slug: details.slug, details };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, fieldErrors: { slug: SLUG_TAKEN_MESSAGE } };
    throw error;
  }
}

/**
 * Updates the editable details of an existing dashboard. Never touches published or enabled
 * widgets. Changing the slug or a domain to one another dashboard uses is refused.
 */
export async function updateDashboardDetails(
  id: string,
  raw: DashboardFormInput,
  deps: DashboardsDeps = defaultDashboardsDeps(),
): Promise<DashboardSaveResult> {
  if (!isUuid(id)) return { ok: false, fieldErrors: {}, error: DASHBOARD_NOT_FOUND_MESSAGE };

  const parsed = dashboardDetailsSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFromZod(parsed.error) };

  const details = parsed.data;
  const fieldErrors: DashboardFieldErrors = {};
  if (await deps.slugExists(details.slug, id)) fieldErrors.slug = SLUG_TAKEN_MESSAGE;
  if (details.domains.length > 0 && (await deps.domainsTaken(details.domains, id))) {
    fieldErrors.domains = DOMAIN_TAKEN_MESSAGE;
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  let updated: boolean;
  try {
    updated = await deps.updateDetails({ id, ...details, now: deps.now() });
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, fieldErrors: { slug: SLUG_TAKEN_MESSAGE } };
    throw error;
  }
  if (!updated) return { ok: false, fieldErrors: {}, error: DASHBOARD_NOT_FOUND_MESSAGE };

  return { ok: true, id, slug: details.slug, details };
}

/** Updates the Published switch and the four widget switches; widget data is left untouched. */
export async function updateDashboardSettings(
  id: string,
  raw: DashboardSettingsInput,
  deps: DashboardsDeps = defaultDashboardsDeps(),
): Promise<DashboardSimpleResult> {
  if (!isUuid(id)) return { ok: false, error: DASHBOARD_NOT_FOUND_MESSAGE };

  const parsed = dashboardSettingsSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: INVALID_DASHBOARD_SETTINGS_MESSAGE };

  const updated = await deps.updateSettings({
    id,
    published: parsed.data.published,
    enabledWidgets: parsed.data.enabledWidgets,
    now: deps.now(),
  });
  if (!updated) return { ok: false, error: DASHBOARD_NOT_FOUND_MESSAGE };

  return { ok: true };
}

/** Deletes a dashboard and, through cascade foreign keys, all of its data. */
export async function deleteDashboard(
  id: string,
  deps: DashboardsDeps = defaultDashboardsDeps(),
): Promise<DashboardSimpleResult> {
  if (!isUuid(id)) return { ok: false, error: DASHBOARD_NOT_FOUND_MESSAGE };

  const deleted = await deps.deleteDashboard(id);
  if (!deleted) return { ok: false, error: DASHBOARD_NOT_FOUND_MESSAGE };

  return { ok: true };
}
