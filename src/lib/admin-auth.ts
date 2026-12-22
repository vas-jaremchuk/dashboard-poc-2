// Admin sign-in rules (docs/spec.md, "Roles and access" and "Email code flow"): who may sign in,
// sending the code and magic link, and exchanging either one for a session. Superusers come from
// SUPERUSER_EMAILS; every other admin is a row in the users table. The dependencies are injectable
// so the rules can be unit-tested without Neon, Resend or the clock.
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import {
  type AccessCodeRecord,
  consumeAccessCode,
  consumeAccessToken,
  createAccessCode,
} from "@/lib/access-codes";
import { INVALID_CODE_MESSAGE, INVALID_EMAIL_MESSAGE, INVALID_LINK_MESSAGE } from "@/lib/auth-messages";
import { normalizedEmailSchema, signInCodeSchema, signInEmailSchema } from "@/lib/auth-schemas";
import { type SendEmailResult, sendSignInEmail } from "@/lib/email";
import { serverEnv } from "@/lib/env";

/** A normalised admin email: trimmed, lower-cased and valid. */
export const adminEmailSchema = normalizedEmailSchema;

export { signInCodeSchema, signInEmailSchema };

/** The allowlist lookup shared by sign-in and the per-request check in getAdminSession(). */
export interface AdminAllowlistDeps {
  /** Lower-cased SUPERUSER_EMAILS. */
  superuserEmails: string[];
  /** Whether the users table has a row for this (already normalised) email. */
  userExists(email: string): Promise<boolean>;
}

export interface AdminAuthDeps extends AdminAllowlistDeps {
  /** Base URL for magic links, without a trailing slash (ADMIN_URL). */
  adminUrl: string;
  now(): Date;
  createAccessCode(input: {
    email: string;
    dashboardId: null;
    now: Date;
  }): Promise<{ code: string; token: string; expiresAt: Date }>;
  consumeAccessCode(input: {
    email: string;
    code: string;
    dashboardId: null;
    now: Date;
  }): Promise<AccessCodeRecord | null>;
  consumeAccessToken(input: {
    token: string;
    dashboardId: null;
    now: Date;
  }): Promise<AccessCodeRecord | null>;
  sendSignInEmail(input: { to: string; code: string; magicLink: string }): Promise<SendEmailResult>;
  /** Records a successful sign-in on the users row, when one exists (superusers have none). */
  recordSignIn(email: string, now: Date): Promise<void>;
}

async function defaultUserExists(email: string): Promise<boolean> {
  const rows = await getDb().select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  return rows.length > 0;
}

/** The real allowlist lookup: SUPERUSER_EMAILS plus a Neon query on the users table. */
export function defaultAdminAllowlistDeps(): AdminAllowlistDeps {
  const env = serverEnv();

  return {
    superuserEmails: env.SUPERUSER_EMAILS,
    userExists: defaultUserExists,
  };
}

/** The real dependencies: Neon, Resend and the wall clock, read at call time. */
export function defaultAdminAuthDeps(): AdminAuthDeps {
  const env = serverEnv();

  return {
    superuserEmails: env.SUPERUSER_EMAILS,
    userExists: defaultUserExists,
    adminUrl: env.ADMIN_URL.replace(/\/+$/, ""),
    now: () => new Date(),
    createAccessCode: (input) => createAccessCode(input),
    consumeAccessCode: (input) => consumeAccessCode(input),
    consumeAccessToken: (input) => consumeAccessToken(input),
    sendSignInEmail: (input) => sendSignInEmail(input),
    async recordSignIn(email, now) {
      await getDb().update(users).set({ lastLoginAt: now }).where(eq(users.email, email));
    },
  };
}

export function normalizeAdminEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Whether an address may sign in as an admin: a superuser, or a row in the users table. Admin domain
 * rules are enforced when admins are added (RD-04); superusers bypass them by design.
 */
export async function isAllowedAdminEmail(email: string, deps: AdminAllowlistDeps): Promise<boolean> {
  const normalized = normalizeAdminEmail(email);
  if (!normalized) return false;
  if (deps.superuserEmails.includes(normalized)) return true;
  return deps.userExists(normalized);
}

export type RequestSignInResult = { ok: true } | { ok: false; fieldError: string };

/**
 * Sends a code and magic link when the address may sign in, and does nothing otherwise. The caller
 * shows the same message in both cases, so the allowlist cannot be discovered by trying addresses.
 */
export async function requestAdminSignIn(
  rawEmail: string,
  deps: AdminAuthDeps = defaultAdminAuthDeps(),
): Promise<RequestSignInResult> {
  const parsed = signInEmailSchema.safeParse({ email: rawEmail });
  if (!parsed.success) return { ok: false, fieldError: INVALID_EMAIL_MESSAGE };

  const email = parsed.data.email;
  if (!(await isAllowedAdminEmail(email, deps))) return { ok: true };

  const now = deps.now();
  const { code, token } = await deps.createAccessCode({ email, dashboardId: null, now });
  const magicLink = `${deps.adminUrl.replace(/\/+$/, "")}/auth/magic?token=${encodeURIComponent(token)}`;

  // A failed send is already logged by sendEmail(); the response stays the same on purpose.
  await deps.sendSignInEmail({ to: email, code, magicLink });

  return { ok: true };
}

export type AdminSignInResult = { ok: true; email: string } | { ok: false; error: string };

/**
 * Signs an admin in with an emailed code. The allowlist is checked again so a user deleted after
 * receiving a code cannot sign in, and the code row is claimed once.
 */
export async function signInAdminWithCode(
  input: { email: string; code: string },
  deps: AdminAuthDeps = defaultAdminAuthDeps(),
): Promise<AdminSignInResult> {
  const parsed = signInCodeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: INVALID_CODE_MESSAGE };

  const { email, code } = parsed.data;
  if (!(await isAllowedAdminEmail(email, deps))) return { ok: false, error: INVALID_CODE_MESSAGE };

  const now = deps.now();
  const record = await deps.consumeAccessCode({ email, code, dashboardId: null, now });
  if (!record) return { ok: false, error: INVALID_CODE_MESSAGE };

  await deps.recordSignIn(record.email, now);
  return { ok: true, email: record.email };
}

/**
 * Signs an admin in with a magic-link token. The row is claimed once, then the allowlist is checked
 * again (the row is the only place the address is known) before the session is allowed.
 */
export async function signInAdminWithMagicToken(
  rawToken: string,
  deps: AdminAuthDeps = defaultAdminAuthDeps(),
): Promise<AdminSignInResult> {
  const token = rawToken.trim();
  if (!token) return { ok: false, error: INVALID_LINK_MESSAGE };

  const now = deps.now();
  const record = await deps.consumeAccessToken({ token, dashboardId: null, now });
  if (!record) return { ok: false, error: INVALID_LINK_MESSAGE };

  if (!(await isAllowedAdminEmail(record.email, deps))) {
    return { ok: false, error: INVALID_LINK_MESSAGE };
  }

  await deps.recordSignIn(record.email, now);
  return { ok: true, email: record.email };
}
