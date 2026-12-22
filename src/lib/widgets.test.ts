import { describe, expect, it } from "vitest";
import { canonicalWidgets, visibleWidgets, WIDGET_KEYS } from "./widgets";

describe("widgets", () => {
  it("uses the fixed order from the spec", () => {
    expect(WIDGET_KEYS).toEqual(["hours", "status", "releases", "reports"]);
  });

  it("filters and orders switched-on widgets in the canonical order", () => {
    expect(visibleWidgets(["reports", "hours", "unknown", "hours"])).toEqual([
      { key: "hours", label: "Hours & Retainer" },
      { key: "reports", label: "Reports & Documentation" },
    ]);
  });

  it("returns all four widgets with their labels when all are switched on", () => {
    expect(visibleWidgets(WIDGET_KEYS).map((widget) => widget.label)).toEqual([
      "Hours & Retainer",
      "Status Updates",
      "Releases",
      "Reports & Documentation",
    ]);
  });

  it("returns no widgets when none are switched on", () => {
    expect(visibleWidgets([])).toEqual([]);
    expect(canonicalWidgets(["nope"])).toEqual([]);
  });
});
