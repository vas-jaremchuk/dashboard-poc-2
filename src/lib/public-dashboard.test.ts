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
    enabledWidgets: ["hours", "status", "releases", "reports"],
    ...overrides,
  };
}

const ADMIN = { adminEmail: "admin@sparkdsg.com" };
const VISITOR = { adminEmail: null };

describe("resolvePublicDashboardView", () => {
  it("shows nothing for an unknown dashboard, with or without an admin session", () => {
    expect(resolvePublicDashboardView(null, VISITOR)).toEqual({ kind: "not-available" });
    expect(resolvePublicDashboardView(null, ADMIN)).toEqual({ kind: "not-available" });
  });

  it("shows nothing to a request without an admin session, even for a published dashboard", () => {
    expect(resolvePublicDashboardView(makeDashboard(), VISITOR)).toEqual({ kind: "not-available" });
    expect(resolvePublicDashboardView(makeDashboard(), {})).toEqual({ kind: "not-available" });
    expect(resolvePublicDashboardView(makeDashboard({ published: false }), VISITOR)).toEqual({
      kind: "not-available",
    });
  });

  it("treats an empty or whitespace admin email as no session", () => {
    expect(resolvePublicDashboardView(makeDashboard(), { adminEmail: "" })).toEqual({
      kind: "not-available",
    });
    expect(resolvePublicDashboardView(makeDashboard(), { adminEmail: "   " })).toEqual({
      kind: "not-available",
    });
  });

  it("previews a published dashboard for a signed-in admin", () => {
    const dashboard = makeDashboard();
    const view = resolvePublicDashboardView(dashboard, ADMIN);

    expect(view.kind).toBe("preview");
    if (view.kind !== "preview") throw new Error("expected a preview view");
    expect(view.dashboard).toBe(dashboard);
    expect(view.widgets).toHaveLength(4);
  });

  it("previews an unpublished dashboard for a signed-in admin", () => {
    const dashboard = makeDashboard({ published: false });
    const view = resolvePublicDashboardView(dashboard, ADMIN);

    expect(view.kind).toBe("preview");
    if (view.kind !== "preview") throw new Error("expected a preview view");
    expect(view.dashboard.published).toBe(false);
    expect(view.widgets).toHaveLength(4);
  });

  it("returns only the switched-on widgets, always in the fixed order", () => {
    const view = resolvePublicDashboardView(
      makeDashboard({ enabledWidgets: ["reports", "status", "unknown", "status"] }),
      ADMIN,
    );

    expect(view.kind).toBe("preview");
    if (view.kind !== "preview") throw new Error("expected a preview view");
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
