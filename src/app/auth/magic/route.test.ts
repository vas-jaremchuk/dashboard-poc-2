import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({
  signInAdminWithMagicToken: vi.fn(),
  signInViewerWithMagicToken: vi.fn(),
  getDashboardBySlug: vi.fn(),
  isDashboardOwnHost: vi.fn((host: string, domains: readonly string[]) => domains.includes(host)),
  createAdminSessionToken: vi.fn(async () => "session-token"),
  createViewerSessionToken: vi.fn(async () => "viewer-token"),
  viewerSessionMaxAge: vi.fn(() => 43_200),
  adminCookieOptions: { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 604_800 },
}));

vi.mock("@/lib/admin-auth", () => ({
  signInAdminWithMagicToken: mocks.signInAdminWithMagicToken,
}));

vi.mock("@/lib/dashboards", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dashboards")>();
  return {
    ...actual,
    getDashboardBySlug: mocks.getDashboardBySlug,
  };
});

vi.mock("@/lib/viewer-auth", () => ({
  isDashboardOwnHost: mocks.isDashboardOwnHost,
  viewerDashboardPath: (input: { host: string; domains: readonly string[]; slug: string }) =>
    mocks.isDashboardOwnHost(input.host, input.domains) ? "/" : `/d/${input.slug}`,
  viewerVerifyPath: (input: { host: string; domains: readonly string[]; slug: string }) =>
    mocks.isDashboardOwnHost(input.host, input.domains) ? "/verify" : `/d/${input.slug}/verify`,
  signInViewerWithMagicToken: mocks.signInViewerWithMagicToken,
}));

vi.mock("@/lib/session", () => ({
  ADMIN_SESSION_COOKIE: "admin_session",
  VIEWER_SESSION_COOKIE: "viewer_session",
  adminSessionCookieOptions: () => mocks.adminCookieOptions,
  viewerSessionCookieOptions: (maxAge: number) => ({
    httpOnly: true,
    sameSite: "lax",
    secure: true,
    path: "/",
    maxAge,
  }),
  viewerSessionMaxAge: mocks.viewerSessionMaxAge,
  createAdminSessionToken: mocks.createAdminSessionToken,
  createViewerSessionToken: mocks.createViewerSessionToken,
}));

const BASE_URL = "https://sf-reports.vercel.app";
const OWN_DOMAIN_URL = "https://reports.organogenesis.com";
const DASHBOARD = {
  id: "dash-1",
  slug: "organogenesis",
  name: "Organogenesis",
  clientName: "Organogenesis Inc.",
  logoUrl: null,
  domains: ["reports.organogenesis.com"],
  allowedDomains: ["organogenesis.com"],
  published: true,
  enabledWidgets: ["hours", "status", "releases", "reports"],
  createdAt: new Date("2026-12-20T10:00:00.000Z"),
  updatedAt: new Date("2026-12-20T10:00:00.000Z"),
};
const EXPIRES_AT = new Date("2026-12-21T10:00:00.000Z");

beforeEach(() => {
  mocks.signInAdminWithMagicToken.mockReset();
  mocks.signInViewerWithMagicToken.mockReset();
  mocks.getDashboardBySlug.mockReset();
  mocks.createAdminSessionToken.mockClear();
  mocks.createViewerSessionToken.mockClear();
  mocks.viewerSessionMaxAge.mockClear();
  mocks.viewerSessionMaxAge.mockReturnValue(43_200);
  mocks.isDashboardOwnHost.mockClear();
  mocks.isDashboardOwnHost.mockImplementation((host, domains) => domains.includes(host));
});

describe("GET /auth/magic", () => {
  it("claims the admin token, sets a 7-day session cookie and redirects to /admin", async () => {
    mocks.signInAdminWithMagicToken.mockResolvedValue({ ok: true, email: "admin@example.com" });

    const response = await GET(new NextRequest(`${BASE_URL}/auth/magic?token=tok-123`));

    expect(mocks.signInAdminWithMagicToken).toHaveBeenCalledWith("tok-123");
    expect(mocks.signInViewerWithMagicToken).not.toHaveBeenCalled();
    expect(mocks.createAdminSessionToken).toHaveBeenCalledWith("admin@example.com");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`${BASE_URL}/admin`);
    const setCookie = response.headers.get("set-cookie");
    expect(setCookie).toContain("admin_session=session-token");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=lax");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toContain("Max-Age=604800");
  });

  it("redirects to the login page with the generic error for a refused admin token", async () => {
    mocks.signInAdminWithMagicToken.mockResolvedValue({ ok: false, error: "not valid" });

    const response = await GET(new NextRequest(`${BASE_URL}/auth/magic?token=bad`));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`${BASE_URL}/admin/login?error=link`);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(mocks.createAdminSessionToken).not.toHaveBeenCalled();
  });

  it("refuses an admin request with no token", async () => {
    mocks.signInAdminWithMagicToken.mockResolvedValue({ ok: false, error: "not valid" });

    const response = await GET(new NextRequest(`${BASE_URL}/auth/magic`));

    expect(mocks.signInAdminWithMagicToken).toHaveBeenCalledWith("");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`${BASE_URL}/admin/login?error=link`);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(mocks.createAdminSessionToken).not.toHaveBeenCalled();
  });

  it("claims a viewer token for its dashboard, sets the viewer cookie and lands on /d/[slug]", async () => {
    mocks.getDashboardBySlug.mockResolvedValue(DASHBOARD);
    mocks.signInViewerWithMagicToken.mockResolvedValue({
      ok: true,
      email: "viewer@organogenesis.com",
      dashboardId: "dash-1",
      slug: "organogenesis",
      domains: DASHBOARD.domains,
      expiresAt: EXPIRES_AT,
    });

    const response = await GET(new NextRequest(`${BASE_URL}/auth/magic?token=tok-123&d=organogenesis`));

    expect(mocks.getDashboardBySlug).toHaveBeenCalledWith("organogenesis");
    expect(mocks.signInViewerWithMagicToken).toHaveBeenCalledWith({
      dashboard: DASHBOARD,
      token: "tok-123",
    });
    expect(mocks.signInAdminWithMagicToken).not.toHaveBeenCalled();
    expect(mocks.createViewerSessionToken).toHaveBeenCalledWith({
      email: "viewer@organogenesis.com",
      dashboardId: "dash-1",
      expiresAt: EXPIRES_AT,
    });
    expect(mocks.viewerSessionMaxAge).toHaveBeenCalledWith(EXPIRES_AT);
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`${BASE_URL}/d/organogenesis`);
    const setCookie = response.headers.get("set-cookie");
    expect(setCookie).toContain("viewer_session=viewer-token");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=lax");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toContain("Max-Age=43200");
  });

  it("lands on / when the viewer magic link is opened on the dashboard's own domain", async () => {
    mocks.getDashboardBySlug.mockResolvedValue(DASHBOARD);
    mocks.signInViewerWithMagicToken.mockResolvedValue({
      ok: true,
      email: "viewer@organogenesis.com",
      dashboardId: "dash-1",
      slug: "organogenesis",
      domains: DASHBOARD.domains,
      expiresAt: EXPIRES_AT,
    });

    const response = await GET(new NextRequest(`${OWN_DOMAIN_URL}/auth/magic?token=tok-123&d=organogenesis`));

    expect(mocks.isDashboardOwnHost).toHaveBeenCalledWith("reports.organogenesis.com", DASHBOARD.domains);
    expect(response.headers.get("location")).toBe(`${OWN_DOMAIN_URL}/`);
    expect(response.headers.get("set-cookie")).toContain("viewer_session=viewer-token");
  });

  it("redirects a refused viewer link to /d/[slug]/verify with the generic error", async () => {
    mocks.getDashboardBySlug.mockResolvedValue(DASHBOARD);
    mocks.signInViewerWithMagicToken.mockResolvedValue({ ok: false, error: "not valid" });

    const response = await GET(new NextRequest(`${BASE_URL}/auth/magic?token=bad&d=organogenesis`));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`${BASE_URL}/d/organogenesis/verify?error=link`);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(mocks.createViewerSessionToken).not.toHaveBeenCalled();
  });

  it("redirects a refused viewer link to /verify on the dashboard's own domain", async () => {
    mocks.getDashboardBySlug.mockResolvedValue(DASHBOARD);
    mocks.signInViewerWithMagicToken.mockResolvedValue({ ok: false, error: "not valid" });

    const response = await GET(new NextRequest(`${OWN_DOMAIN_URL}/auth/magic?token=bad&d=organogenesis`));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`${OWN_DOMAIN_URL}/verify?error=link`);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("sends an unknown viewer slug to the public dashboard path without claiming a token", async () => {
    mocks.getDashboardBySlug.mockResolvedValue(null);

    const response = await GET(new NextRequest(`${BASE_URL}/auth/magic?token=tok&d=missing`));

    expect(mocks.signInViewerWithMagicToken).not.toHaveBeenCalled();
    expect(mocks.signInAdminWithMagicToken).not.toHaveBeenCalled();
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`${BASE_URL}/d/missing`);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("sends an invalid viewer slug to a public not-available path without reflecting the input", async () => {
    mocks.getDashboardBySlug.mockResolvedValue(null);

    const response = await GET(new NextRequest(`${BASE_URL}/auth/magic?token=tok&d=Not%20Valid`));

    expect(mocks.signInViewerWithMagicToken).not.toHaveBeenCalled();
    expect(mocks.signInAdminWithMagicToken).not.toHaveBeenCalled();
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`${BASE_URL}/d/-`);
    expect(response.headers.get("set-cookie")).toBeNull();
  });
});
