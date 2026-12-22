import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({
  signInAdminWithMagicToken: vi.fn(),
  createAdminSessionToken: vi.fn(async () => "session-token"),
  adminCookieOptions: { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 604_800 },
}));

vi.mock("@/lib/admin-auth", () => ({
  signInAdminWithMagicToken: mocks.signInAdminWithMagicToken,
}));

vi.mock("@/lib/session", () => ({
  ADMIN_SESSION_COOKIE: "admin_session",
  adminSessionCookieOptions: () => mocks.adminCookieOptions,
  createAdminSessionToken: mocks.createAdminSessionToken,
}));

const BASE_URL = "https://sf-reports.vercel.app";

beforeEach(() => {
  mocks.signInAdminWithMagicToken.mockReset();
  mocks.createAdminSessionToken.mockClear();
});

describe("GET /auth/magic", () => {
  it("claims the admin token, sets a 7-day session cookie and redirects to /admin", async () => {
    mocks.signInAdminWithMagicToken.mockResolvedValue({ ok: true, email: "admin@example.com" });

    const response = await GET(new NextRequest(`${BASE_URL}/auth/magic?token=tok-123`));

    expect(mocks.signInAdminWithMagicToken).toHaveBeenCalledWith("tok-123");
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
});
