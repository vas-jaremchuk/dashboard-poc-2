import { describe, expect, it } from "vitest";
import { canonicalWidgets, visibleWidgets, WIDGET_KEYS } from "./widgets";

describe("widgets", () => {
  it("uses the fixed order from the spec", () => {
    expect(WIDGET_KEYS).toEqual(["hours", "status", "releases", "reports"]);
  });

  it("filters and orders switched-on widgets in the canonical order", () => {
    expect(visibleWidgets(["reports", "hours", "unknown", "hours"])).toEqual([
      {
        key: "hours",
        label: "Hours & Retainer",
        tabLabel: "Hours",
        heading: "Hours & Retainer Overview",
      },
      {
        key: "reports",
        label: "Reports & Documentation",
        tabLabel: "Reports",
        heading: "Reports & Documentation",
      },
    ]);
  });

  it("returns all four widgets with their admin labels, public tab labels and public headings", () => {
    const widgets = visibleWidgets(WIDGET_KEYS);
    expect(widgets.map((widget) => widget.label)).toEqual([
      "Hours & Retainer",
      "Status Updates",
      "Releases",
      "Reports & Documentation",
    ]);
    expect(widgets.map((widget) => widget.tabLabel)).toEqual(["Hours", "Status", "Releases", "Reports"]);
    expect(widgets.map((widget) => widget.heading)).toEqual([
      "Hours & Retainer Overview",
      "Status Updates & Planned Work",
      "Releases",
      "Reports & Documentation",
    ]);
  });

  it("returns no widgets when none are switched on", () => {
    expect(visibleWidgets([])).toEqual([]);
    expect(canonicalWidgets(["nope"])).toEqual([]);
  });
});
