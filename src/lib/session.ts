// Admin and viewer sessions: signed JWTs in HTTP-only cookies, no session table (docs/spec.md,
// "Architecture"). Admin cookies last 7 days and are cleared on logout. Viewer cookies hold the one
// dashboard they open and never outlive the code that was sent for them (at most 24 hours). The admin
// allowlist and the viewer's dashboard access are rechecked on every request, so losing access ends it.
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { type AdminAllowlistDeps, defaultAdminAllowlistDeps, isAllowedAdminEmail } from "@/lib/admin-auth";
import { serverEnv } from "@/lib/env";

export const ADMIN_SESSION_COOKIE = "admin_session";
/** Admin sessions last 7 days (docs/spec.md, "Decisions"). */
export const ADMIN_SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export const VIEWER_SESSION_COOKIE = "viewer_session";
/** A viewer session never lasts more than 24 hours after the code was sent (docs/spec.md). */
export const VIEWER_SESSION_MAX_TTL_SECONDS = 24 * 60 * 60;

const SESSION_ALGORITHM = "HS256";

export interface AdminSession {
  email: string;
  role: "admin";
  expiresAt: Date;
}

export interface ViewerSession {
  email: string;
  role: "viewer";
  dashboardId: string;
  expiresAt: Date;
}

export interface SessionTokenOptions {
  /** Defaults to SESSION_SECRET from the environment. */
  secret?: string;
  /** Defaults to the current time; injectable for tests. */
  now?: Date;
}

export type AdminSessionTokenOptions = SessionTokenOptions;
export type ViewerSessionTokenOptions = SessionTokenOptions;

export interface ViewerSessionTokenInput {
  email: string;
  dashboardId: string;
  /** Usually access_codes.expires_at; capped at 24 hours from now. */
  expiresAt: Date;
}

function signingKey(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

function tokenSecret(options: SessionTokenOptions): string {
  return options.secret ?? serverEnv().SESSION_SECRET;
}

/** Signs a 7-day admin session token for an email. */
export async function createAdminSessionToken(
  email: string,
  options: AdminSessionTokenOptions = {},
): Promise<string> {
  const now = options.now ?? new Date();
  const expiresAt = new Date(now.getTime() + ADMIN_SESSION_TTL_SECONDS * 1000);

  return new SignJWT({ email: email.trim().toLowerCase(), role: "admin" })
    .setProtectedHeader({ alg: SESSION_ALGORITHM })
    .setIssuedAt(Math.floor(now.getTime() / 1000))
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(signingKey(tokenSecret(options)));
}

/**
 * Verifies a session token. Returns null for anything unusable: a bad signature, a wrong role, an
 * expired token or a malformed payload. Never throws.
 */
export async function verifyAdminSessionToken(
  token: string,
  options: AdminSessionTokenOptions = {},
): Promise<AdminSession | null> {
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, signingKey(tokenSecret(options)), {
      algorithms: [SESSION_ALGORITHM],
      currentDate: options.now ?? new Date(),
    });

    if (payload.role !== "admin") return null;
    if (typeof payload.email !== "string" || !payload.email) return null;
    if (typeof payload.exp !== "number") return null;

    return {
      email: payload.email,
      role: "admin",
      expiresAt: new Date(payload.exp * 1000),
    };
  } catch {
    return null;
  }
}

/**
 * Signs a viewer session token scoped to one dashboard. Its expiry is the code row's expiry (at most
 * 24 hours after the code was sent), never later than 24 hours from now.
 */
export async function createViewerSessionToken(
  input: ViewerSessionTokenInput,
  options: ViewerSessionTokenOptions = {},
): Promise<string> {
  const now = options.now ?? new Date();
  const maxExpiry = now.getTime() + VIEWER_SESSION_MAX_TTL_SECONDS * 1000;
  const expiresAtMs = Math.min(input.expiresAt.getTime(), maxExpiry);

  return new SignJWT({
    email: input.email.trim().toLowerCase(),
    role: "viewer",
    dashboardId: input.dashboardId,
  })
    .setProtectedHeader({ alg: SESSION_ALGORITHM })
    .setIssuedAt(Math.floor(now.getTime() / 1000))
    .setExpirationTime(Math.floor(expiresAtMs / 1000))
    .sign(signingKey(tokenSecret(options)));
}

/** Verifies a viewer session token, rejecting admin tokens, other roles and missing dashboard scopes. */
export async function verifyViewerSessionToken(
  token: string,
  options: ViewerSessionTokenOptions = {},
): Promise<ViewerSession | null> {
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, signingKey(tokenSecret(options)), {
      algorithms: [SESSION_ALGORITHM],
      currentDate: options.now ?? new Date(),
    });

    if (payload.role !== "viewer") return null;
    if (typeof payload.email !== "string" || !payload.email) return null;
    if (typeof payload.dashboardId !== "string" || !payload.dashboardId) return null;
    if (typeof payload.exp !== "number") return null;

    return {
      email: payload.email,
      role: "viewer",
      dashboardId: payload.dashboardId,
      expiresAt: new Date(payload.exp * 1000),
    };
  } catch {
    return null;
  }
}

export interface SessionCookieOptions {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  maxAge: number;
}

export type AdminSessionCookieOptions = SessionCookieOptions;
export type ViewerSessionCookieOptions = SessionCookieOptions;

/** Cookie flags for the admin session: HTTP-only, same-site, secure in production, 7 days. */
export function adminSessionCookieOptions(
  maxAge: number = ADMIN_SESSION_TTL_SECONDS,
): AdminSessionCookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

/** Remaining cookie lifetime until a viewer code expires, capped at 24 hours and never negative. */
export function viewerSessionMaxAge(expiresAt: Date, now: Date = new Date()): number {
  const remainingSeconds = Math.floor((expiresAt.getTime() - now.getTime()) / 1000);
  return Math.max(0, Math.min(VIEWER_SESSION_MAX_TTL_SECONDS, remainingSeconds));
}

/** Cookie flags for a viewer session: HTTP-only, same-site, secure in production, code-bound maxAge. */
export function viewerSessionCookieOptions(
  maxAge: number = VIEWER_SESSION_MAX_TTL_SECONDS,
): ViewerSessionCookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

/**
 * The signed-in admin, or null when the cookie is missing, invalid or expired, or when the email
 * is no longer in the users table or SUPERUSER_EMAILS. The allowlist is checked on every call so a
 * deleted admin loses access on their next request; lookup failures fail closed.
 */
export async function getAdminSession(deps?: AdminAllowlistDeps): Promise<AdminSession | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
    if (!token) return null;

    const session = await verifyAdminSessionToken(token);
    if (!session) return null;

    const allowlist = deps ?? defaultAdminAllowlistDeps();
    if (!(await isAllowedAdminEmail(session.email, allowlist))) return null;

    return session;
  } catch {
    return null;
  }
}

/** The viewer session for this browser, or null when the cookie is missing, invalid or expired. */
export async function getViewerSession(): Promise<ViewerSession | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(VIEWER_SESSION_COOKIE)?.value;
    if (!token) return null;
    return await verifyViewerSessionToken(token);
  } catch {
    return null;
  }
}

/** Returns the signed-in admin or redirects to /admin/login (server components and actions). */
export async function requireAdminSession(deps?: AdminAllowlistDeps): Promise<AdminSession> {
  const session = await getAdminSession(deps);
  if (!session) redirect("/admin/login");
  return session;
}

/** Sets the 7-day admin session cookie (server actions and route handlers only). */
export async function setAdminSessionCookie(email: string): Promise<void> {
  const token = await createAdminSessionToken(email);
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_SESSION_COOKIE, token, adminSessionCookieOptions());
}

/** Sets the viewer session cookie scoped to one dashboard, expiring with the claimed code row. */
export async function setViewerSessionCookie(input: {
  email: string;
  dashboardId: string;
  expiresAt: Date;
  now?: Date;
}): Promise<void> {
  const now = input.now ?? new Date();
  const token = await createViewerSessionToken(
    { email: input.email, dashboardId: input.dashboardId, expiresAt: input.expiresAt },
    { now },
  );
  const cookieStore = await cookies();
  cookieStore.set(
    VIEWER_SESSION_COOKIE,
    token,
    viewerSessionCookieOptions(viewerSessionMaxAge(input.expiresAt, now)),
  );
}

/** Clears the admin session cookie, ending the session in this browser. */
export async function clearAdminSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_SESSION_COOKIE);
}
