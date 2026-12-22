import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { proxy } from "./proxy";

const mocks = vi.hoisted(() => ({
  getDashboardByDomain: vi.fn(),
}));

vi.mock("@/lib/dashboards", () => ({
  getDashboardByDomain: mocks.getDashboardByDomain,
}));

const OWN_DOMAIN_URL = "https://reports.organogenesis.com";
const DASHBOARD = {
  id: "11111111-1111-4111-8111-111111111111",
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

beforeEach(() => {
  mocks.getDashboardByDomain.mockReset();
});

describe("proxy", () => {
  it("rewrites / on a dashboard's own domain to its /d/[slug] page", async () => {
    mocks.getDashboardByDomain.mockResolvedValue(DASHBOARD);

    const response = await proxy(new NextRequest(`${OWN_DOMAIN_URL}/`));

    expect(mocks.getDashboardByDomain).toHaveBeenCalledWith("reports.organogenesis.com");
    expect(response.headers.get("x-middleware-rewrite")).toBe(`${OWN_DOMAIN_URL}/d/organogenesis`);
  });

  it("preserves the widget query string when rewriting /", async () => {
    mocks.getDashboardByDomain.mockResolvedValue(DASHBOARD);

    const response = await proxy(new NextRequest(`${OWN_DOMAIN_URL}/?widget=status`));

    expect(response.headers.get("x-middleware-rewrite")).toBe(
      `${OWN_DOMAIN_URL}/d/organogenesis?widget=status`,
    );
  });

  it("rewrites /verify to the code page and preserves the query string", async () => {
    mocks.getDashboardByDomain.mockResolvedValue(DASHBOARD);

    const response = await proxy(
      new NextRequest(`${OWN_DOMAIN_URL}/verify?error=link&email=viewer%40organogenesis.com`),
    );

    const rewrite = response.headers.get("x-middleware-rewrite");
    expect(rewrite).not.toBeNull();
    const url = new URL(rewrite ?? "");
    expect(url.pathname).toBe("/d/organogenesis/verify");
    expect(url.searchParams.get("error")).toBe("link");
    expect(url.searchParams.get("email")).toBe("viewer@organogenesis.com");
  });

  it("still rewrites unpublished dashboards so the public page shows preview or not available", async () => {
    mocks.getDashboardByDomain.mockResolvedValue({ ...DASHBOARD, published: false });

    const response = await proxy(new NextRequest(`${OWN_DOMAIN_URL}/`));

    expect(response.headers.get("x-middleware-rewrite")).toBe(`${OWN_DOMAIN_URL}/d/organogenesis`);
  });

  it("passes through unknown hosts without rewriting", async () => {
    mocks.getDashboardByDomain.mockResolvedValue(null);

    const response = await proxy(new NextRequest("https://admin.example.com/"));

    expect(mocks.getDashboardByDomain).toHaveBeenCalledWith("admin.example.com");
    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("ignores paths other than / and /verify", async () => {
    mocks.getDashboardByDomain.mockResolvedValue(DASHBOARD);

    for (const path of ["/admin", "/d/organogenesis", "/auth/magic"]) {
      const response = await proxy(new NextRequest(`${OWN_DOMAIN_URL}${path}`));
      expect(response.headers.get("x-middleware-rewrite")).toBeNull();
    }
    expect(mocks.getDashboardByDomain).not.toHaveBeenCalled();
  });

  it("matches only / and /verify", async () => {
    const { config } = await import("./proxy");
    expect(config.matcher).toEqual(["/", "/verify"]);
  });
});
