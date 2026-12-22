// Viewer sign-in rules (docs/spec.md, "Roles and access > Viewers" and "Email code flow"): a viewer
// may request a code and magic link only for a published dashboard whose allowed domains contain the
// email's domain. Either credential opens only the dashboard it was issued for, and the session it
// creates ends when that credential would have expired (at most 24 hours after sending). Dependencies
// are injectable so the rules can be unit-tested without Neon, Resend or the clock.
import {
  type AccessCodeRecord,
  consumeAccessCode,
  consumeAccessToken,
  createAccessCode,
} from "@/lib/access-codes";
import { INVALID_CODE_MESSAGE, INVALID_EMAIL_MESSAGE, INVALID_LINK_MESSAGE } from "@/lib/auth-messages";
import { normalizedEmailSchema, signInCodeSchema, signInEmailSchema } from "@/lib/auth-schemas";
import { dashboardSlugSchema, getDashboardBySlug as findDashboardBySlug } from "@/lib/dashboards";
import { type SendEmailResult, sendSignInEmail } from "@/lib/email";
import { serverEnv } from "@/lib/env";

/** The dashboard fields viewer sign-in needs; a full dashboard record fits this shape. */
export interface ViewerDashboard {
  id: string;
  slug: string;
  published: boolean;
  domains: readonly string[];
  allowedDomains: readonly string[];
}

export interface ViewerAuthDeps {
  /** Base URL for magic links when a dashboard has no own domain, without a trailing slash (ADMIN_URL). */
  adminUrl: string;
  now(): Date;
  getDashboardBySlug(slug: string): Promise<ViewerDashboard | null>;
  createAccessCode(input: {
    email: string;
    dashboardId: string;
    now: Date;
  }): Promise<{ code: string; token: string; expiresAt: Date }>;
  consumeAccessCode(input: {
    email: string;
    code: string;
    dashboardId: string;
    now: Date;
  }): Promise<AccessCodeRecord | null>;
  consumeAccessToken(input: {
    token: string;
    dashboardId: string;
    now: Date;
  }): Promise<AccessCodeRecord | null>;
  sendSignInEmail(input: { to: string; code: string; magicLink: string }): Promise<SendEmailResult>;
}

/** The real dependencies: Neon, Resend and the wall clock, read at call time. */
export function defaultViewerAuthDeps(): ViewerAuthDeps {
  const env = serverEnv();

  return {
    adminUrl: env.ADMIN_URL.replace(/\/+$/, ""),
    now: () => new Date(),
    getDashboardBySlug: (slug) => findDashboardBySlug(slug),
    createAccessCode: (input) => createAccessCode(input),
    consumeAccessCode: (input) => consumeAccessCode(input),
    consumeAccessToken: (input) => consumeAccessToken(input),
    sendSignInEmail: (input) => sendSignInEmail(input),
  };
}

function normalizeDomain(domain: string): string {
  return domain
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
}

/** Normalises a request host (lower-case, no port, no trailing dot) for domain matching. */
export function normalizeRequestHost(rawHost: string): string {
  return rawHost.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.+$/, "");
}

/** The domain part of an email address, lower-cased, or null when there is none. */
export function emailDomain(email: string): string | null {
  const normalized = email.trim().toLowerCase();
  const at = normalized.lastIndexOf("@");
  if (at <= 0 || at === normalized.length - 1) return null;
  return normalized.slice(at + 1);
}

/** Whether the email's domain is on the dashboard's allowed list (exact domain match). */
export function isAllowedViewerEmail(email: string, allowedDomains: readonly string[]): boolean {
  const domain = emailDomain(email);
  if (!domain) return false;
  return allowedDomains.some((allowed) => normalizeDomain(allowed) === domain);
}

/**
 * The dashboard's own domain to use in magic links, if any. When both a vercel.app alias and a real
 * domain are configured, the real domain is preferred.
 */
export function pickDashboardDomain(domains: readonly string[]): string | null {
  const normalized = domains.map(normalizeDomain).filter(Boolean);
  if (normalized.length === 0) return null;
  return normalized.find((domain) => !domain.endsWith(".vercel.app")) ?? normalized[0] ?? null;
}

/** Whether a request host is one of the dashboard's own domains (with or without a port). */
export function isDashboardOwnHost(host: string, domains: readonly string[]): boolean {
  const normalizedHost = normalizeRequestHost(host);
  if (!normalizedHost) return false;
  return domains.some((domain) => normalizeDomain(domain) === normalizedHost);
}

/** Where a signed-in viewer lands: / on the dashboard's own domain, otherwise /d/[slug]. */
export function viewerDashboardPath(input: {
  host: string;
  domains: readonly string[];
  slug: string;
}): string {
  return isDashboardOwnHost(input.host, input.domains) ? "/" : `/d/${input.slug}`;
}

/** Where a viewer enters a code or sees a refused link: /verify on the own domain, otherwise /d/[slug]/verify. */
export function viewerVerifyPath(input: { host: string; domains: readonly string[]; slug: string }): string {
  return isDashboardOwnHost(input.host, input.domains) ? "/verify" : `/d/${input.slug}/verify`;
}

/**
 * Builds the viewer magic link: the dashboard's own domain when it has one, otherwise ADMIN_URL. The
 * `d` parameter scopes the token claim to the dashboard and lets the handler choose the landing page.
 */
export function buildViewerMagicLink(input: {
  adminUrl: string;
  slug: string;
  domains: readonly string[];
  token: string;
}): string {
  const ownDomain = pickDashboardDomain(input.domains);
  const base = ownDomain ? `https://${ownDomain}` : input.adminUrl.replace(/\/+$/, "");
  const token = encodeURIComponent(input.token);
  const slug = encodeURIComponent(input.slug);
  return `${base}/auth/magic?token=${token}&d=${slug}`;
}

export type RequestViewerSignInResult = { ok: true } | { ok: false; fieldError: string };

/**
 * Sends a code and magic link when the dashboard is published and the email's domain is allowed, and
 * does nothing otherwise. The caller shows the same message for every valid email, so neither the
 * allowed list nor the dashboard's existence can be discovered by trying addresses.
 */
export async function requestViewerSignIn(
  input: { slug: string; email: string },
  deps: ViewerAuthDeps = defaultViewerAuthDeps(),
): Promise<RequestViewerSignInResult> {
  const parsedEmail = signInEmailSchema.safeParse({ email: input.email });
  if (!parsedEmail.success) return { ok: false, fieldError: INVALID_EMAIL_MESSAGE };

  const parsedSlug = dashboardSlugSchema.safeParse(input.slug);
  if (!parsedSlug.success) return { ok: true };

  const email = parsedEmail.data.email;
  const dashboard = await deps.getDashboardBySlug(parsedSlug.data);
  if (!dashboard?.published) return { ok: true };
  if (!isAllowedViewerEmail(email, dashboard.allowedDomains)) return { ok: true };

  const now = deps.now();
  const { code, token } = await deps.createAccessCode({ email, dashboardId: dashboard.id, now });
  const magicLink = buildViewerMagicLink({
    adminUrl: deps.adminUrl,
    slug: dashboard.slug,
    domains: dashboard.domains,
    token,
  });

  // A failed send is already logged by sendEmail(); the response stays the same on purpose.
  await deps.sendSignInEmail({ to: email, code, magicLink });

  return { ok: true };
}

export type ViewerSignInResult =
  | {
      ok: true;
      email: string;
      dashboardId: string;
      slug: string;
      domains: string[];
      expiresAt: Date;
    }
  | { ok: false; error: string };

/**
 * Signs a viewer in with an emailed code. Published status and the allowed domain are checked again
 * so access revoked after sending takes effect, and the code row is claimed once for this dashboard.
 */
export async function signInViewerWithCode(
  input: { slug: string; email: string; code: string },
  deps: ViewerAuthDeps = defaultViewerAuthDeps(),
): Promise<ViewerSignInResult> {
  const parsed = signInCodeSchema.safeParse({ email: input.email, code: input.code });
  if (!parsed.success) return { ok: false, error: INVALID_CODE_MESSAGE };

  const parsedSlug = dashboardSlugSchema.safeParse(input.slug);
  if (!parsedSlug.success) return { ok: false, error: INVALID_CODE_MESSAGE };

  const dashboard = await deps.getDashboardBySlug(parsedSlug.data);
  if (!dashboard?.published) return { ok: false, error: INVALID_CODE_MESSAGE };
  if (!isAllowedViewerEmail(parsed.data.email, dashboard.allowedDomains)) {
    return { ok: false, error: INVALID_CODE_MESSAGE };
  }

  const now = deps.now();
  const record = await deps.consumeAccessCode({
    email: parsed.data.email,
    code: parsed.data.code,
    dashboardId: dashboard.id,
    now,
  });
  if (!record || record.dashboardId !== dashboard.id || record.email !== parsed.data.email) {
    return { ok: false, error: INVALID_CODE_MESSAGE };
  }

  return {
    ok: true,
    email: record.email,
    dashboardId: dashboard.id,
    slug: dashboard.slug,
    domains: [...dashboard.domains],
    expiresAt: record.expiresAt,
  };
}

/**
 * Signs a viewer in with a magic-link token scoped to the dashboard named by the link. The row is
 * claimed once, then published status and the allowed domain are checked again before the session
 * is allowed.
 */
export async function signInViewerWithMagicToken(
  input: { dashboard: ViewerDashboard; token: string },
  deps: ViewerAuthDeps = defaultViewerAuthDeps(),
): Promise<ViewerSignInResult> {
  const token = input.token.trim();
  if (!token) return { ok: false, error: INVALID_LINK_MESSAGE };

  const dashboard = input.dashboard;
  if (!dashboard.published) return { ok: false, error: INVALID_LINK_MESSAGE };

  const now = deps.now();
  const record = await deps.consumeAccessToken({
    token,
    dashboardId: dashboard.id,
    now,
  });
  if (!record || record.dashboardId !== dashboard.id) {
    return { ok: false, error: INVALID_LINK_MESSAGE };
  }
  if (!isAllowedViewerEmail(record.email, dashboard.allowedDomains)) {
    return { ok: false, error: INVALID_LINK_MESSAGE };
  }

  return {
    ok: true,
    email: record.email,
    dashboardId: dashboard.id,
    slug: dashboard.slug,
    domains: [...dashboard.domains],
    expiresAt: record.expiresAt,
  };
}

export { normalizedEmailSchema as viewerEmailSchema };
