// Admin sessions: signed JWTs in HTTP-only cookies, no session table (docs/spec.md,
// "Architecture"). Admin cookies last 7 days and are cleared on logout. The email is checked against
// the allowlist on every admin request, so removing an admin ends their access on the next request.
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { type AdminAllowlistDeps, defaultAdminAllowlistDeps, isAllowedAdminEmail } from "@/lib/admin-auth";
import { serverEnv } from "@/lib/env";

export const ADMIN_SESSION_COOKIE = "admin_session";
/** Admin sessions last 7 days (docs/spec.md, "Decisions"). */
export const ADMIN_SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

const SESSION_ALGORITHM = "HS256";

export interface AdminSession {
  email: string;
  role: "admin";
  expiresAt: Date;
}

export interface SessionTokenOptions {
  /** Defaults to SESSION_SECRET from the environment. */
  secret?: string;
  /** Defaults to the current time; injectable for tests. */
  now?: Date;
}

export type AdminSessionTokenOptions = SessionTokenOptions;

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

export interface SessionCookieOptions {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  maxAge: number;
}

export type AdminSessionCookieOptions = SessionCookieOptions;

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

/** Clears the admin session cookie, ending the session in this browser. */
export async function clearAdminSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_SESSION_COOKIE);
}
