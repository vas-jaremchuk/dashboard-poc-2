import { decodeJwt, SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminAllowlistDeps } from "./admin-auth";
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  adminSessionCookieOptions,
  clearAdminSessionCookie,
  createAdminSessionToken,
  createViewerSessionToken,
  getAdminSession,
  getViewerSession,
  requireAdminSession,
  setAdminSessionCookie,
  setViewerSessionCookie,
  VIEWER_SESSION_COOKIE,
  VIEWER_SESSION_MAX_TTL_SECONDS,
  verifyAdminSessionToken,
  verifyViewerSessionToken,
  viewerSessionCookieOptions,
  viewerSessionMaxAge,
} from "./session";

const mocks = vi.hoisted(() => ({
  secret: "test-secret-test-secret-test-secret",
  cookieStore: {
    get: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
  },
  redirect: vi.fn((url: string): never => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

vi.mock("@/lib/env", () => ({
  serverEnv: () => ({ SESSION_SECRET: mocks.secret }),
}));

vi.mock("next/headers", () => ({
  cookies: async () => mocks.cookieStore,
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));

function allowlistDeps(overrides: Partial<AdminAllowlistDeps> = {}): AdminAllowlistDeps {
  return {
    superuserEmails: [],
    userExists: vi.fn(async () => true),
    ...overrides,
  };
}

beforeEach(() => {
  mocks.cookieStore.get.mockReset();
  mocks.cookieStore.set.mockReset();
  mocks.cookieStore.delete.mockReset();
  mocks.redirect.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("admin session token", () => {
  it("round-trips the email and role and expires after 7 days", async () => {
    const now = new Date("2026-12-20T10:00:00.000Z");

    const token = await createAdminSessionToken("Admin@Example.com", { secret: mocks.secret, now });
    const session = await verifyAdminSessionToken(token, { secret: mocks.secret, now });

    expect(session).toEqual({
      email: "admin@example.com",
      role: "admin",
      expiresAt: new Date("2026-12-27T10:00:00.000Z"),
    });
  });

  it("sets exp exactly 7 days after iat", async () => {
    const now = new Date("2026-12-20T10:00:00.000Z");

    const token = await createAdminSessionToken("admin@example.com", { secret: mocks.secret, now });
    const payload = decodeJwt(token);

    expect(ADMIN_SESSION_TTL_SECONDS).toBe(604_800);
    expect(typeof payload.iat).toBe("number");
    expect(typeof payload.exp).toBe("number");
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(ADMIN_SESSION_TTL_SECONDS);
  });

  it("accepts a token just before expiry and rejects it after", async () => {
    const now = new Date("2026-12-20T10:00:00.000Z");
    const token = await createAdminSessionToken("admin@example.com", { secret: mocks.secret, now });
    const justBefore = new Date(now.getTime() + (ADMIN_SESSION_TTL_SECONDS - 1) * 1000);
    const after = new Date(now.getTime() + (ADMIN_SESSION_TTL_SECONDS + 1) * 1000);

    expect(await verifyAdminSessionToken(token, { secret: mocks.secret, now: justBefore })).not.toBeNull();
    expect(await verifyAdminSessionToken(token, { secret: mocks.secret, now: after })).toBeNull();
  });

  it("rejects a token signed with another secret", async () => {
    const token = await createAdminSessionToken("admin@example.com", {
      secret: "another-secret-another-secret-1234",
    });

    expect(await verifyAdminSessionToken(token, { secret: mocks.secret })).toBeNull();
  });

  it("rejects a tampered token", async () => {
    const token = await createAdminSessionToken("admin@example.com", { secret: mocks.secret });
    const tampered = `${token.slice(0, -3)}abc`;

    expect(await verifyAdminSessionToken(tampered, { secret: mocks.secret })).toBeNull();
  });

  it("rejects a token whose role is not admin", async () => {
    const token = await new SignJWT({ email: "viewer@example.com", role: "viewer" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(mocks.secret));

    expect(await verifyAdminSessionToken(token, { secret: mocks.secret })).toBeNull();
  });

  it("rejects an empty token", async () => {
    expect(await verifyAdminSessionToken("", { secret: mocks.secret })).toBeNull();
  });
});

describe("admin session cookie", () => {
  it("is HTTP-only, same-site, path-wide and lasts 7 days", () => {
    expect(adminSessionCookieOptions()).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
      maxAge: ADMIN_SESSION_TTL_SECONDS,
    });
  });

  it("is secure in production", () => {
    vi.stubEnv("NODE_ENV", "production");

    expect(adminSessionCookieOptions().secure).toBe(true);
  });

  it("reads a valid session from the cookie when the email is still allowed", async () => {
    const deps = allowlistDeps();
    const token = await createAdminSessionToken("Admin@Example.com", { secret: mocks.secret });
    mocks.cookieStore.get.mockReturnValue({ name: ADMIN_SESSION_COOKIE, value: token });

    const session = await getAdminSession(deps);

    expect(mocks.cookieStore.get).toHaveBeenCalledWith(ADMIN_SESSION_COOKIE);
    expect(deps.userExists).toHaveBeenCalledWith("admin@example.com");
    expect(session?.email).toBe("admin@example.com");
  });

  it("allows a superuser without a users row", async () => {
    const userExists = vi.fn(async () => false);
    const deps = allowlistDeps({ superuserEmails: ["dev@gmail.com"], userExists });
    const token = await createAdminSessionToken("dev@gmail.com", { secret: mocks.secret });
    mocks.cookieStore.get.mockReturnValue({ name: ADMIN_SESSION_COOKIE, value: token });

    const session = await getAdminSession(deps);

    expect(session?.email).toBe("dev@gmail.com");
    expect(userExists).not.toHaveBeenCalled();
  });

  it("returns null when the admin was deleted from the users table", async () => {
    const deps = allowlistDeps({ userExists: vi.fn(async () => false) });
    const token = await createAdminSessionToken("deleted@sparkdsg.com", { secret: mocks.secret });
    mocks.cookieStore.get.mockReturnValue({ name: ADMIN_SESSION_COOKIE, value: token });

    await expect(getAdminSession(deps)).resolves.toBeNull();
    expect(deps.userExists).toHaveBeenCalledWith("deleted@sparkdsg.com");
  });

  it("returns null when the superuser was removed from SUPERUSER_EMAILS", async () => {
    const deps = allowlistDeps({ superuserEmails: [], userExists: vi.fn(async () => false) });
    const token = await createAdminSessionToken("dev@gmail.com", { secret: mocks.secret });
    mocks.cookieStore.get.mockReturnValue({ name: ADMIN_SESSION_COOKIE, value: token });

    await expect(getAdminSession(deps)).resolves.toBeNull();
  });

  it("fails closed when the allowlist lookup throws", async () => {
    const deps = allowlistDeps({
      userExists: vi.fn(async () => {
        throw new Error("database unavailable");
      }),
    });
    const token = await createAdminSessionToken("admin@example.com", { secret: mocks.secret });
    mocks.cookieStore.get.mockReturnValue({ name: ADMIN_SESSION_COOKIE, value: token });

    await expect(getAdminSession(deps)).resolves.toBeNull();
  });

  it("returns null when the cookie is missing or invalid without checking the allowlist", async () => {
    const deps = allowlistDeps();
    mocks.cookieStore.get.mockReturnValue(undefined);

    await expect(getAdminSession(deps)).resolves.toBeNull();

    mocks.cookieStore.get.mockReturnValue({ name: ADMIN_SESSION_COOKIE, value: "not-a-jwt" });

    await expect(getAdminSession(deps)).resolves.toBeNull();
    expect(deps.userExists).not.toHaveBeenCalled();
  });

  it("sets a signed cookie when signing in", async () => {
    await setAdminSessionCookie("admin@example.com");

    expect(mocks.cookieStore.set).toHaveBeenCalledTimes(1);
    const [name, value, options] = mocks.cookieStore.set.mock.calls[0] as [string, string, unknown];

    expect(name).toBe(ADMIN_SESSION_COOKIE);
    expect(options).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: ADMIN_SESSION_TTL_SECONDS,
    });
    expect((await verifyAdminSessionToken(value, { secret: mocks.secret }))?.email).toBe("admin@example.com");
  });

  it("deletes the cookie on logout", async () => {
    await clearAdminSessionCookie();

    expect(mocks.cookieStore.delete).toHaveBeenCalledWith(ADMIN_SESSION_COOKIE);
  });
});

describe("requireAdminSession", () => {
  it("returns the session when the cookie is valid", async () => {
    const deps = allowlistDeps();
    const token = await createAdminSessionToken("admin@example.com", { secret: mocks.secret });
    mocks.cookieStore.get.mockReturnValue({ name: ADMIN_SESSION_COOKIE, value: token });

    await expect(requireAdminSession(deps)).resolves.toMatchObject({ email: "admin@example.com" });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("redirects to the login page when there is no session", async () => {
    mocks.cookieStore.get.mockReturnValue(undefined);

    await expect(requireAdminSession()).rejects.toThrow("NEXT_REDIRECT:/admin/login");
    expect(mocks.redirect).toHaveBeenCalledWith("/admin/login");
  });

  it("redirects to the login page when the admin was revoked", async () => {
    const deps = allowlistDeps({ userExists: vi.fn(async () => false) });
    const token = await createAdminSessionToken("deleted@sparkdsg.com", { secret: mocks.secret });
    mocks.cookieStore.get.mockReturnValue({ name: ADMIN_SESSION_COOKIE, value: token });

    await expect(requireAdminSession(deps)).rejects.toThrow("NEXT_REDIRECT:/admin/login");
    expect(mocks.redirect).toHaveBeenCalledWith("/admin/login");
  });
});

describe("viewer session token", () => {
  const NOW = new Date("2026-12-20T10:00:00.000Z");
  const EXPIRES_AT = new Date("2026-12-21T10:00:00.000Z");

  it("round-trips the email, role, dashboard ID and code expiry", async () => {
    const token = await createViewerSessionToken(
      { email: "Viewer@Organogenesis.com", dashboardId: "dash-1", expiresAt: EXPIRES_AT },
      { secret: mocks.secret, now: NOW },
    );
    const session = await verifyViewerSessionToken(token, { secret: mocks.secret, now: NOW });

    expect(session).toEqual({
      email: "viewer@organogenesis.com",
      role: "viewer",
      dashboardId: "dash-1",
      expiresAt: EXPIRES_AT,
    });
  });

  it("uses the code's expiry and caps a later expiry at 24 hours from now", async () => {
    const farFuture = new Date(NOW.getTime() + 48 * 60 * 60 * 1000);
    const token = await createViewerSessionToken(
      { email: "viewer@organogenesis.com", dashboardId: "dash-1", expiresAt: farFuture },
      { secret: mocks.secret, now: NOW },
    );
    const payload = decodeJwt(token);

    expect(VIEWER_SESSION_MAX_TTL_SECONDS).toBe(86_400);
    expect(payload.exp).toBe(Math.floor(NOW.getTime() / 1000) + VIEWER_SESSION_MAX_TTL_SECONDS);
  });

  it("rejects a token after the code expiry", async () => {
    const token = await createViewerSessionToken(
      { email: "viewer@organogenesis.com", dashboardId: "dash-1", expiresAt: EXPIRES_AT },
      { secret: mocks.secret, now: NOW },
    );

    const justBefore = new Date(EXPIRES_AT.getTime() - 1000);
    const after = new Date(EXPIRES_AT.getTime() + 1000);
    expect(await verifyViewerSessionToken(token, { secret: mocks.secret, now: justBefore })).not.toBeNull();
    expect(await verifyViewerSessionToken(token, { secret: mocks.secret, now: after })).toBeNull();
  });

  it("rejects an admin token, a missing dashboard ID and a wrong secret", async () => {
    const adminToken = await createAdminSessionToken("admin@example.com", {
      secret: mocks.secret,
      now: NOW,
    });
    const noDashboardToken = await new SignJWT({
      email: "viewer@example.com",
      role: "viewer",
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(mocks.secret));
    const otherSecretToken = await createViewerSessionToken(
      { email: "viewer@organogenesis.com", dashboardId: "dash-1", expiresAt: EXPIRES_AT },
      { secret: "another-secret-another-secret-1234", now: NOW },
    );

    expect(await verifyViewerSessionToken(adminToken, { secret: mocks.secret, now: NOW })).toBeNull();
    expect(await verifyViewerSessionToken(noDashboardToken, { secret: mocks.secret, now: NOW })).toBeNull();
    expect(await verifyViewerSessionToken(otherSecretToken, { secret: mocks.secret, now: NOW })).toBeNull();
  });

  it("rejects a viewer token from the admin verifier", async () => {
    const token = await createViewerSessionToken(
      { email: "viewer@organogenesis.com", dashboardId: "dash-1", expiresAt: EXPIRES_AT },
      { secret: mocks.secret, now: NOW },
    );

    expect(await verifyAdminSessionToken(token, { secret: mocks.secret, now: NOW })).toBeNull();
  });

  it("rejects an empty token", async () => {
    expect(await verifyViewerSessionToken("", { secret: mocks.secret })).toBeNull();
  });
});

describe("viewer session cookie", () => {
  const NOW = new Date("2026-12-20T10:00:00.000Z");

  it("is HTTP-only, same-site, path-wide and capped at 24 hours by default", () => {
    expect(viewerSessionCookieOptions()).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
      maxAge: VIEWER_SESSION_MAX_TTL_SECONDS,
    });
  });

  it("is secure in production", () => {
    vi.stubEnv("NODE_ENV", "production");

    expect(viewerSessionCookieOptions().secure).toBe(true);
  });

  it("computes the remaining lifetime from the code expiry and caps it at 24 hours", () => {
    expect(viewerSessionMaxAge(new Date(NOW.getTime() + 6 * 60 * 60 * 1000), NOW)).toBe(21_600);
    expect(viewerSessionMaxAge(new Date(NOW.getTime() + 48 * 60 * 60 * 1000), NOW)).toBe(86_400);
    expect(viewerSessionMaxAge(new Date(NOW.getTime() - 1000), NOW)).toBe(0);
  });

  it("sets a code-bound viewer cookie scoped to the dashboard", async () => {
    const expiresAt = new Date(NOW.getTime() + 6 * 60 * 60 * 1000);
    await setViewerSessionCookie({
      email: "viewer@organogenesis.com",
      dashboardId: "dash-1",
      expiresAt,
      now: NOW,
    });

    expect(mocks.cookieStore.set).toHaveBeenCalledTimes(1);
    const [name, value, options] = mocks.cookieStore.set.mock.calls[0] as [string, string, unknown];

    expect(name).toBe(VIEWER_SESSION_COOKIE);
    expect(options).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 21_600,
    });
    expect(await verifyViewerSessionToken(value, { secret: mocks.secret, now: NOW })).toEqual({
      email: "viewer@organogenesis.com",
      role: "viewer",
      dashboardId: "dash-1",
      expiresAt,
    });
  });

  it("reads a valid viewer session from the cookie", async () => {
    const token = await createViewerSessionToken(
      {
        email: "viewer@organogenesis.com",
        dashboardId: "dash-1",
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
      { secret: mocks.secret },
    );
    mocks.cookieStore.get.mockReturnValue({ name: VIEWER_SESSION_COOKIE, value: token });

    const session = await getViewerSession();

    expect(mocks.cookieStore.get).toHaveBeenCalledWith(VIEWER_SESSION_COOKIE);
    expect(session?.email).toBe("viewer@organogenesis.com");
    expect(session?.dashboardId).toBe("dash-1");
  });

  it("returns null when the viewer cookie is missing", async () => {
    mocks.cookieStore.get.mockReturnValue(undefined);

    expect(await getViewerSession()).toBeNull();
  });
});
