import { describe, expect, it, vi } from "vitest";
import type { AccessCodeRecord } from "./access-codes";
import { INVALID_CODE_MESSAGE, INVALID_EMAIL_MESSAGE, INVALID_LINK_MESSAGE } from "./auth-messages";
import {
  buildViewerMagicLink,
  emailDomain,
  isAllowedViewerEmail,
  isDashboardOwnHost,
  pickDashboardDomain,
  requestViewerSignIn,
  signInViewerWithCode,
  signInViewerWithMagicToken,
  type ViewerAuthDeps,
  type ViewerDashboard,
  viewerDashboardPath,
  viewerVerifyPath,
} from "./viewer-auth";

const NOW = new Date("2026-12-20T10:00:00.000Z");
const EXPIRES_AT = new Date("2026-12-21T10:00:00.000Z");
const ADMIN_URL = "https://sf-reports.vercel.app";
const DASHBOARD_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_DASHBOARD_ID = "22222222-2222-4222-8222-222222222222";

function makeDashboard(overrides: Partial<ViewerDashboard> = {}): ViewerDashboard {
  return {
    id: DASHBOARD_ID,
    slug: "organogenesis",
    published: true,
    domains: [],
    allowedDomains: ["organogenesis.com"],
    ...overrides,
  };
}

function makeDeps(overrides: Partial<ViewerAuthDeps> = {}): ViewerAuthDeps {
  return {
    adminUrl: ADMIN_URL,
    now: () => NOW,
    getDashboardBySlug: vi.fn(async () => makeDashboard()),
    createAccessCode: vi.fn(async () => ({ code: "123456", token: "token-abc", expiresAt: EXPIRES_AT })),
    consumeAccessCode: vi.fn(async () => null),
    consumeAccessToken: vi.fn(async () => null),
    sendSignInEmail: vi.fn(async () => ({ ok: true as const, id: "email_1" })),
    ...overrides,
  };
}

function accessCodeRecord(overrides: Partial<AccessCodeRecord> = {}): AccessCodeRecord {
  return {
    id: "row-1",
    email: "viewer@organogenesis.com",
    dashboardId: DASHBOARD_ID,
    expiresAt: EXPIRES_AT,
    usedAt: NOW,
    ...overrides,
  };
}

describe("viewer email and domain helpers", () => {
  it("extracts the domain of a normalised email", () => {
    expect(emailDomain(" Viewer@Organogenesis.COM ")).toBe("organogenesis.com");
    expect(emailDomain("no-at-sign")).toBeNull();
    expect(emailDomain("@example.com")).toBeNull();
    expect(emailDomain("viewer@")).toBeNull();
  });

  it("allows only exact allowed domains, normalising case and leading @", () => {
    const allowed = ["@Organogenesis.com", "sparkdsg.com"];

    expect(isAllowedViewerEmail(" Viewer@organogenesis.com ", allowed)).toBe(true);
    expect(isAllowedViewerEmail("viewer@sub.organogenesis.com", allowed)).toBe(false);
    expect(isAllowedViewerEmail("viewer@notorganogenesis.com", allowed)).toBe(false);
    expect(isAllowedViewerEmail("viewer@gmail.com", allowed)).toBe(false);
    expect(isAllowedViewerEmail("not-an-email", allowed)).toBe(false);
  });

  it("picks the dashboard's own domain, preferring a real domain over a vercel.app alias", () => {
    expect(pickDashboardDomain([])).toBeNull();
    expect(pickDashboardDomain(["organogenesis-reports.vercel.app", "reports.organogenesis.com"])).toBe(
      "reports.organogenesis.com",
    );
    expect(pickDashboardDomain(["organogenesis-reports.vercel.app"])).toBe(
      "organogenesis-reports.vercel.app",
    );
  });

  it("matches the request host against the dashboard's own domains", () => {
    const domains = ["Reports.Organogenesis.com", "organogenesis-reports.vercel.app"];

    expect(isDashboardOwnHost("reports.organogenesis.com", domains)).toBe(true);
    expect(isDashboardOwnHost("reports.organogenesis.com:3000", domains)).toBe(true);
    expect(isDashboardOwnHost("reports.organogenesis.com.", domains)).toBe(true);
    expect(isDashboardOwnHost("sf-reports.vercel.app", domains)).toBe(false);
  });

  it("keeps viewer navigation on / and /verify on the own domain, otherwise /d/[slug]", () => {
    const domains = ["reports.organogenesis.com"];

    expect(viewerDashboardPath({ host: "reports.organogenesis.com", domains, slug: "organogenesis" })).toBe(
      "/",
    );
    expect(viewerDashboardPath({ host: "sf-reports.vercel.app", domains, slug: "organogenesis" })).toBe(
      "/d/organogenesis",
    );
    expect(viewerVerifyPath({ host: "reports.organogenesis.com:3000", domains, slug: "organogenesis" })).toBe(
      "/verify",
    );
    expect(viewerVerifyPath({ host: "sf-reports.vercel.app", domains, slug: "organogenesis" })).toBe(
      "/d/organogenesis/verify",
    );
  });

  it("builds the magic link on the own domain or ADMIN_URL with a dashboard scope", () => {
    expect(
      buildViewerMagicLink({
        adminUrl: ADMIN_URL,
        slug: "organogenesis",
        domains: ["reports.organogenesis.com"],
        token: "tok",
      }),
    ).toBe("https://reports.organogenesis.com/auth/magic?token=tok&d=organogenesis");
    expect(
      buildViewerMagicLink({
        adminUrl: `${ADMIN_URL}/`,
        slug: "organogenesis",
        domains: ["organogenesis-reports.vercel.app", "reports.organogenesis.com"],
        token: "tok",
      }),
    ).toBe("https://reports.organogenesis.com/auth/magic?token=tok&d=organogenesis");
    expect(
      buildViewerMagicLink({
        adminUrl: `${ADMIN_URL}/`,
        slug: "organogenesis",
        domains: [],
        token: "a+b/c",
      }),
    ).toBe(`${ADMIN_URL}/auth/magic?token=a%2Bb%2Fc&d=organogenesis`);
  });
});

describe("requestViewerSignIn", () => {
  it("creates one code for the dashboard and sends one email with code and link to an allowed address", async () => {
    const deps = makeDeps();

    const result = await requestViewerSignIn(
      { slug: " Organogenesis ", email: " Viewer@Organogenesis.com " },
      deps,
    );

    expect(result).toEqual({ ok: true });
    expect(deps.getDashboardBySlug).toHaveBeenCalledWith("organogenesis");
    expect(deps.createAccessCode).toHaveBeenCalledTimes(1);
    expect(deps.createAccessCode).toHaveBeenCalledWith({
      email: "viewer@organogenesis.com",
      dashboardId: DASHBOARD_ID,
      now: NOW,
    });
    expect(deps.sendSignInEmail).toHaveBeenCalledTimes(1);
    expect(deps.sendSignInEmail).toHaveBeenCalledWith({
      to: "viewer@organogenesis.com",
      code: "123456",
      magicLink: `${ADMIN_URL}/auth/magic?token=token-abc&d=organogenesis`,
    });
  });

  it("uses the dashboard's own domain in the magic link when it has one", async () => {
    const deps = makeDeps({
      getDashboardBySlug: vi.fn(async () => makeDashboard({ domains: ["reports.organogenesis.com"] })),
    });

    await requestViewerSignIn({ slug: "organogenesis", email: "viewer@organogenesis.com" }, deps);

    expect(deps.sendSignInEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        magicLink: "https://reports.organogenesis.com/auth/magic?token=token-abc&d=organogenesis",
      }),
    );
  });

  it("issues separate dashboard-scoped codes for the same email domain on several dashboards", async () => {
    const dashboards = new Map<string, ViewerDashboard>([
      ["organogenesis", makeDashboard()],
      [
        "other",
        makeDashboard({
          id: OTHER_DASHBOARD_ID,
          slug: "other",
          domains: ["reports.other.com"],
        }),
      ],
    ]);
    const deps = makeDeps({
      getDashboardBySlug: vi.fn(async (slug: string) => dashboards.get(slug) ?? null),
      createAccessCode: vi
        .fn()
        .mockResolvedValueOnce({ code: "111111", token: "tok-a", expiresAt: EXPIRES_AT })
        .mockResolvedValueOnce({ code: "222222", token: "tok-b", expiresAt: EXPIRES_AT }),
    });

    await requestViewerSignIn({ slug: "organogenesis", email: "viewer@organogenesis.com" }, deps);
    await requestViewerSignIn({ slug: "other", email: "viewer@organogenesis.com" }, deps);

    expect(deps.createAccessCode).toHaveBeenNthCalledWith(1, {
      email: "viewer@organogenesis.com",
      dashboardId: DASHBOARD_ID,
      now: NOW,
    });
    expect(deps.createAccessCode).toHaveBeenNthCalledWith(2, {
      email: "viewer@organogenesis.com",
      dashboardId: OTHER_DASHBOARD_ID,
      now: NOW,
    });
    expect(deps.sendSignInEmail).toHaveBeenNthCalledWith(1, {
      to: "viewer@organogenesis.com",
      code: "111111",
      magicLink: `${ADMIN_URL}/auth/magic?token=tok-a&d=organogenesis`,
    });
    expect(deps.sendSignInEmail).toHaveBeenNthCalledWith(2, {
      to: "viewer@organogenesis.com",
      code: "222222",
      magicLink: "https://reports.other.com/auth/magic?token=tok-b&d=other",
    });
  });

  it("creates and sends nothing for a disallowed domain, with the same result", async () => {
    const deps = makeDeps();

    const result = await requestViewerSignIn({ slug: "organogenesis", email: "viewer@gmail.com" }, deps);

    expect(result).toEqual({ ok: true });
    expect(deps.createAccessCode).not.toHaveBeenCalled();
    expect(deps.sendSignInEmail).not.toHaveBeenCalled();
  });

  it("creates and sends nothing when the dashboard has no allowed domains", async () => {
    const deps = makeDeps({
      getDashboardBySlug: vi.fn(async () => makeDashboard({ allowedDomains: [] })),
    });

    const result = await requestViewerSignIn(
      { slug: "organogenesis", email: "viewer@organogenesis.com" },
      deps,
    );

    expect(result).toEqual({ ok: true });
    expect(deps.createAccessCode).not.toHaveBeenCalled();
    expect(deps.sendSignInEmail).not.toHaveBeenCalled();
  });

  it("creates and sends nothing for an unpublished or unknown dashboard, with the same result", async () => {
    const unpublished = makeDeps({
      getDashboardBySlug: vi.fn(async () => makeDashboard({ published: false })),
    });
    const unknown = makeDeps({ getDashboardBySlug: vi.fn(async () => null) });

    expect(
      await requestViewerSignIn({ slug: "organogenesis", email: "viewer@organogenesis.com" }, unpublished),
    ).toEqual({ ok: true });
    expect(
      await requestViewerSignIn({ slug: "missing", email: "viewer@organogenesis.com" }, unknown),
    ).toEqual({
      ok: true,
    });
    expect(unpublished.createAccessCode).not.toHaveBeenCalled();
    expect(unpublished.sendSignInEmail).not.toHaveBeenCalled();
    expect(unknown.createAccessCode).not.toHaveBeenCalled();
    expect(unknown.sendSignInEmail).not.toHaveBeenCalled();
  });

  it("returns a field error for an invalid address without looking up or sending", async () => {
    const deps = makeDeps();

    const result = await requestViewerSignIn({ slug: "organogenesis", email: "not-an-email" }, deps);

    expect(result).toEqual({ ok: false, fieldError: INVALID_EMAIL_MESSAGE });
    expect(deps.getDashboardBySlug).not.toHaveBeenCalled();
    expect(deps.createAccessCode).not.toHaveBeenCalled();
    expect(deps.sendSignInEmail).not.toHaveBeenCalled();
  });

  it("treats an invalid slug like no access without looking up or sending", async () => {
    const deps = makeDeps();

    const result = await requestViewerSignIn({ slug: "Not Valid!", email: "viewer@organogenesis.com" }, deps);

    expect(result).toEqual({ ok: true });
    expect(deps.getDashboardBySlug).not.toHaveBeenCalled();
    expect(deps.createAccessCode).not.toHaveBeenCalled();
    expect(deps.sendSignInEmail).not.toHaveBeenCalled();
  });

  it("still reports the same success when the email provider fails", async () => {
    const deps = makeDeps({
      sendSignInEmail: vi.fn(async () => ({ ok: false as const, error: "Could not send email." })),
    });

    const result = await requestViewerSignIn(
      { slug: "organogenesis", email: "viewer@organogenesis.com" },
      deps,
    );

    expect(result).toEqual({ ok: true });
    expect(deps.createAccessCode).toHaveBeenCalledTimes(1);
    expect(deps.sendSignInEmail).toHaveBeenCalledTimes(1);
  });
});

describe("signInViewerWithCode", () => {
  it("claims the code once for the dashboard and returns the code row's expiry", async () => {
    const deps = makeDeps({
      consumeAccessCode: vi.fn(async () => accessCodeRecord()),
    });

    const result = await signInViewerWithCode(
      { slug: "organogenesis", email: " Viewer@Organogenesis.com ", code: " 123456 " },
      deps,
    );

    expect(result).toEqual({
      ok: true,
      email: "viewer@organogenesis.com",
      dashboardId: DASHBOARD_ID,
      slug: "organogenesis",
      domains: [],
      expiresAt: EXPIRES_AT,
    });
    expect(deps.consumeAccessCode).toHaveBeenCalledWith({
      email: "viewer@organogenesis.com",
      code: "123456",
      dashboardId: DASHBOARD_ID,
      now: NOW,
    });
  });

  it("returns the dashboard domains so the action can redirect on the own domain", async () => {
    const deps = makeDeps({
      getDashboardBySlug: vi.fn(async () => makeDashboard({ domains: ["reports.organogenesis.com"] })),
      consumeAccessCode: vi.fn(async () => accessCodeRecord()),
    });

    const result = await signInViewerWithCode(
      { slug: "organogenesis", email: "viewer@organogenesis.com", code: "123456" },
      deps,
    );

    expect(result).toMatchObject({ ok: true, domains: ["reports.organogenesis.com"] });
  });

  it("refuses a used, wrong, expired or other-dashboard code", async () => {
    const deps = makeDeps({ consumeAccessCode: vi.fn(async () => null) });

    const result = await signInViewerWithCode(
      { slug: "organogenesis", email: "viewer@organogenesis.com", code: "123456" },
      deps,
    );

    expect(result).toEqual({ ok: false, error: INVALID_CODE_MESSAGE });
  });

  it("refuses a claimed row that belongs to another dashboard", async () => {
    const deps = makeDeps({
      consumeAccessCode: vi.fn(async () => accessCodeRecord({ dashboardId: OTHER_DASHBOARD_ID })),
    });

    const result = await signInViewerWithCode(
      { slug: "organogenesis", email: "viewer@organogenesis.com", code: "123456" },
      deps,
    );

    expect(result).toEqual({ ok: false, error: INVALID_CODE_MESSAGE });
  });

  it("refuses a code once the dashboard is unpublished or the domain was removed", async () => {
    const unpublished = makeDeps({
      getDashboardBySlug: vi.fn(async () => makeDashboard({ published: false })),
      consumeAccessCode: vi.fn(async () => accessCodeRecord()),
    });
    const removedDomain = makeDeps({
      getDashboardBySlug: vi.fn(async () => makeDashboard({ allowedDomains: ["sparkdsg.com"] })),
      consumeAccessCode: vi.fn(async () => accessCodeRecord()),
    });

    expect(
      await signInViewerWithCode(
        { slug: "organogenesis", email: "viewer@organogenesis.com", code: "123456" },
        unpublished,
      ),
    ).toEqual({ ok: false, error: INVALID_CODE_MESSAGE });
    expect(
      await signInViewerWithCode(
        { slug: "organogenesis", email: "viewer@organogenesis.com", code: "123456" },
        removedDomain,
      ),
    ).toEqual({ ok: false, error: INVALID_CODE_MESSAGE });
    expect(unpublished.consumeAccessCode).not.toHaveBeenCalled();
    expect(removedDomain.consumeAccessCode).not.toHaveBeenCalled();
  });

  it("refuses malformed input without querying the database", async () => {
    const deps = makeDeps();

    expect(
      await signInViewerWithCode(
        { slug: "organogenesis", email: "viewer@organogenesis.com", code: "12ab" },
        deps,
      ),
    ).toEqual({ ok: false, error: INVALID_CODE_MESSAGE });
    expect(await signInViewerWithCode({ slug: "organogenesis", email: "bad", code: "123456" }, deps)).toEqual(
      { ok: false, error: INVALID_CODE_MESSAGE },
    );
    expect(
      await signInViewerWithCode(
        { slug: "Bad Slug!", email: "viewer@organogenesis.com", code: "123456" },
        deps,
      ),
    ).toEqual({ ok: false, error: INVALID_CODE_MESSAGE });
    expect(deps.getDashboardBySlug).not.toHaveBeenCalled();
    expect(deps.consumeAccessCode).not.toHaveBeenCalled();
  });
});

describe("signInViewerWithMagicToken", () => {
  it("claims the token once for the dashboard and returns the code row's expiry", async () => {
    const dashboard = makeDashboard();
    const deps = makeDeps({
      consumeAccessToken: vi.fn(async () => accessCodeRecord()),
    });

    const result = await signInViewerWithMagicToken({ dashboard, token: " token-abc " }, deps);

    expect(result).toEqual({
      ok: true,
      email: "viewer@organogenesis.com",
      dashboardId: DASHBOARD_ID,
      slug: "organogenesis",
      domains: [],
      expiresAt: EXPIRES_AT,
    });
    expect(deps.consumeAccessToken).toHaveBeenCalledWith({
      token: "token-abc",
      dashboardId: DASHBOARD_ID,
      now: NOW,
    });
  });

  it("refuses used, expired, missing or other-dashboard tokens", async () => {
    const dashboard = makeDashboard();
    const deps = makeDeps({ consumeAccessToken: vi.fn(async () => null) });

    expect(await signInViewerWithMagicToken({ dashboard, token: "stale" }, deps)).toEqual({
      ok: false,
      error: INVALID_LINK_MESSAGE,
    });
    expect(await signInViewerWithMagicToken({ dashboard, token: "   " }, deps)).toEqual({
      ok: false,
      error: INVALID_LINK_MESSAGE,
    });
    expect(deps.consumeAccessToken).toHaveBeenCalledTimes(1);
  });

  it("refuses a claimed row that belongs to another dashboard", async () => {
    const dashboard = makeDashboard();
    const deps = makeDeps({
      consumeAccessToken: vi.fn(async () => accessCodeRecord({ dashboardId: OTHER_DASHBOARD_ID })),
    });

    expect(await signInViewerWithMagicToken({ dashboard, token: "token-abc" }, deps)).toEqual({
      ok: false,
      error: INVALID_LINK_MESSAGE,
    });
  });

  it("refuses a token for an unpublished dashboard without claiming it", async () => {
    const dashboard = makeDashboard({ published: false });
    const deps = makeDeps({
      consumeAccessToken: vi.fn(async () => accessCodeRecord()),
    });

    expect(await signInViewerWithMagicToken({ dashboard, token: "token-abc" }, deps)).toEqual({
      ok: false,
      error: INVALID_LINK_MESSAGE,
    });
    expect(deps.consumeAccessToken).not.toHaveBeenCalled();
  });

  it("refuses a token once the allowed domain was removed", async () => {
    const dashboard = makeDashboard({ allowedDomains: ["sparkdsg.com"] });
    const deps = makeDeps({
      consumeAccessToken: vi.fn(async () => accessCodeRecord()),
    });

    expect(await signInViewerWithMagicToken({ dashboard, token: "token-abc" }, deps)).toEqual({
      ok: false,
      error: INVALID_LINK_MESSAGE,
    });
    expect(deps.consumeAccessToken).toHaveBeenCalledTimes(1);
  });
});
