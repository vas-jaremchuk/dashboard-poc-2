import { describe, expect, it } from "vitest";
import {
  type PublicDashboardSummary,
  resolvePublicDashboardView,
  resolveSelectedWidget,
} from "./public-dashboard";
import { visibleWidgets } from "./widgets";

function makeDashboard(overrides: Partial<PublicDashboardSummary> = {}): PublicDashboardSummary {
  return {
    id: "dash-1",
    slug: "organogenesis",
    name: "Organogenesis",
    clientName: "Organogenesis Inc.",
    logoUrl: null,
    published: true,
    allowedDomains: ["organogenesis.com"],
    enabledWidgets: ["hours", "status", "releases", "reports"],
    ...overrides,
  };
}

const ADMIN = { adminEmail: "admin@sparkdsg.com" };
const VISITOR = {};
const MATCHING_VIEWER = {
  viewerDashboardId: "dash-1",
  viewerEmail: "viewer@organogenesis.com",
};
const OTHER_VIEWER = {
  viewerDashboardId: "dash-2",
  viewerEmail: "viewer@organogenesis.com",
};

describe("resolvePublicDashboardView", () => {
  it("shows nothing for an unknown dashboard, with or without any session", () => {
    expect(resolvePublicDashboardView(null, VISITOR)).toEqual({ kind: "not-available" });
    expect(resolvePublicDashboardView(null, ADMIN)).toEqual({ kind: "not-available" });
    expect(resolvePublicDashboardView(null, MATCHING_VIEWER)).toEqual({ kind: "not-available" });
  });

  it("hides an unpublished dashboard from viewers but previews it for admins", () => {
    const dashboard = makeDashboard({ published: false });

    expect(resolvePublicDashboardView(dashboard, VISITOR)).toEqual({ kind: "not-available" });
    expect(resolvePublicDashboardView(dashboard, MATCHING_VIEWER)).toEqual({ kind: "not-available" });

    const view = resolvePublicDashboardView(dashboard, ADMIN);
    expect(view.kind).toBe("preview");
    if (view.kind !== "preview") throw new Error("expected a preview view");
    expect(view.dashboard.published).toBe(false);
  });

  it("shows the email form on a published dashboard without a matching viewer session", () => {
    const dashboard = makeDashboard();

    expect(resolvePublicDashboardView(dashboard, VISITOR)).toEqual({
      kind: "email-form",
      dashboard,
    });
    expect(resolvePublicDashboardView(dashboard, {})).toEqual({
      kind: "email-form",
      dashboard,
    });
    expect(resolvePublicDashboardView(dashboard, OTHER_VIEWER)).toEqual({
      kind: "email-form",
      dashboard,
    });
  });

  it("shows a published dashboard to a viewer session for that dashboard and allowed domain", () => {
    const dashboard = makeDashboard();
    const view = resolvePublicDashboardView(dashboard, MATCHING_VIEWER);

    expect(view.kind).toBe("viewer");
    if (view.kind !== "viewer") throw new Error("expected a viewer view");
    expect(view.dashboard).toBe(dashboard);
    expect(view.widgets).toHaveLength(4);
  });

  it("matches the viewer's email domain case-insensitively", () => {
    const view = resolvePublicDashboardView(makeDashboard(), {
      viewerDashboardId: "dash-1",
      viewerEmail: " Viewer@Organogenesis.COM ",
    });

    expect(view.kind).toBe("viewer");
  });

  it("refuses a matching session once the viewer's domain is removed from the allowed list", () => {
    const dashboard = makeDashboard({ allowedDomains: ["sparkdsg.com"] });

    expect(resolvePublicDashboardView(dashboard, MATCHING_VIEWER)).toEqual({
      kind: "email-form",
      dashboard,
    });
    expect(resolvePublicDashboardView(makeDashboard({ allowedDomains: [] }), MATCHING_VIEWER)).toEqual({
      kind: "email-form",
      dashboard: makeDashboard({ allowedDomains: [] }),
    });
  });

  it("does not treat a session with a missing email as a valid viewer", () => {
    expect(
      resolvePublicDashboardView(makeDashboard(), { viewerDashboardId: "dash-1", viewerEmail: null }),
    ).toEqual({ kind: "email-form", dashboard: makeDashboard() });
    expect(resolvePublicDashboardView(makeDashboard(), { viewerDashboardId: "dash-1" })).toEqual({
      kind: "email-form",
      dashboard: makeDashboard(),
    });
  });

  it("previews a published dashboard for a signed-in admin even with a viewer session", () => {
    expect(resolvePublicDashboardView(makeDashboard(), ADMIN).kind).toBe("preview");
    expect(
      resolvePublicDashboardView(makeDashboard(), {
        adminEmail: "admin@sparkdsg.com",
        viewerDashboardId: "dash-1",
        viewerEmail: "viewer@organogenesis.com",
      }).kind,
    ).toBe("preview");
  });

  it("treats an empty or whitespace admin email as no session", () => {
    expect(resolvePublicDashboardView(makeDashboard({ published: false }), { adminEmail: "" })).toEqual({
      kind: "not-available",
    });
    expect(resolvePublicDashboardView(makeDashboard(), { adminEmail: "   " })).toEqual({
      kind: "email-form",
      dashboard: makeDashboard(),
    });
    expect(resolvePublicDashboardView(makeDashboard(), { adminEmail: "   ", ...MATCHING_VIEWER }).kind).toBe(
      "viewer",
    );
  });

  it("returns only the switched-on widgets, always in the fixed order", () => {
    const view = resolvePublicDashboardView(
      makeDashboard({ enabledWidgets: ["reports", "status", "unknown", "status"] }),
      MATCHING_VIEWER,
    );

    if (view.kind !== "viewer") throw new Error("expected a viewer view");
    expect(view.widgets).toEqual([
      {
        key: "status",
        label: "Status Updates",
        tabLabel: "Status",
        heading: "Status Updates & Planned Work",
      },
      {
        key: "reports",
        label: "Reports & Documentation",
        tabLabel: "Reports",
        heading: "Reports & Documentation",
      },
    ]);
  });

  it("resolves a preview with no widgets when every widget is switched off", () => {
    const view = resolvePublicDashboardView(makeDashboard({ enabledWidgets: [] }), ADMIN);

    expect(view.kind).toBe("preview");
    if (view.kind !== "preview") throw new Error("expected a preview view");
    expect(view.widgets).toEqual([]);
  });
});

describe("resolveSelectedWidget", () => {
  const allWidgets = visibleWidgets(["hours", "status", "releases", "reports"]);

  it("returns null when no widget is switched on", () => {
    expect(resolveSelectedWidget([], "hours")).toBeNull();
    expect(resolveSelectedWidget([], null)).toBeNull();
  });

  it("opens the first switched-on widget when no selection is requested", () => {
    expect(resolveSelectedWidget(allWidgets, undefined)?.key).toBe("hours");
    expect(resolveSelectedWidget(allWidgets, null)?.key).toBe("hours");
    expect(resolveSelectedWidget(allWidgets, "")?.key).toBe("hours");
  });

  it("opens the requested widget when it is switched on", () => {
    expect(resolveSelectedWidget(allWidgets, "status")?.key).toBe("status");
    expect(resolveSelectedWidget(allWidgets, "reports")?.key).toBe("reports");
  });

  it("falls back to the first switched-on widget for an unknown or switched-off selection", () => {
    const onlyReleasesAndReports = visibleWidgets(["reports", "releases"]);
    expect(resolveSelectedWidget(allWidgets, "unknown")?.key).toBe("hours");
    expect(resolveSelectedWidget(onlyReleasesAndReports, "hours")?.key).toBe("releases");
    expect(resolveSelectedWidget(onlyReleasesAndReports, "status")?.key).toBe("releases");
  });

  it("ignores repeated query values and opens the first switched-on widget", () => {
    expect(resolveSelectedWidget(allWidgets, ["status", "reports"])?.key).toBe("hours");
  });
});
