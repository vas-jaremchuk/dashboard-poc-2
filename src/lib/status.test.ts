import { describe, expect, it } from "vitest";
import {
  defaultSelectedStatusWeek,
  statusWeekHasContent,
  weekPeriodsWithStatusData,
  weeksForStatusPicker,
} from "./status";
import { emptyStatusData } from "./weekly-data";

describe("statusWeekHasContent", () => {
  it("is false for missing or empty weeks", () => {
    expect(statusWeekHasContent(undefined)).toBe(false);
    expect(statusWeekHasContent(emptyStatusData())).toBe(false);
  });

  it("is true when any list has items", () => {
    expect(
      statusWeekHasContent({
        completed: [],
        in_progress: ["Work"],
        planned: [],
      }),
    ).toBe(true);
  });
});

describe("weekPeriodsWithStatusData", () => {
  it("lists content weeks newest first", () => {
    const weeks = {
      "2026-12-01": { completed: ["a"], in_progress: [], planned: [] },
      "2026-12-15": emptyStatusData(),
      "2026-12-22": { completed: [], in_progress: [], planned: ["b"] },
    };
    expect(weekPeriodsWithStatusData(weeks)).toEqual(["2026-12-22", "2026-12-01"]);
  });
});

describe("weeksForStatusPicker", () => {
  it("returns contiguous Mondays between earliest and latest content weeks", () => {
    const weeks = {
      "2026-12-01": { completed: ["old"], in_progress: [], planned: [] },
      "2026-12-22": { completed: ["new"], in_progress: [], planned: [] },
    };
    expect(weeksForStatusPicker(weeks)).toEqual(["2026-12-22", "2026-12-15", "2026-12-08", "2026-12-01"]);
  });

  it("returns empty when there is no content", () => {
    expect(weeksForStatusPicker({})).toEqual([]);
    expect(weeksForStatusPicker({ "2026-12-01": emptyStatusData() })).toEqual([]);
  });

  it("crosses a year boundary", () => {
    const weeks = {
      "2026-12-28": { completed: ["old"], in_progress: [], planned: [] },
      "2027-01-11": { completed: ["new"], in_progress: [], planned: [] },
    };
    expect(weeksForStatusPicker(weeks)).toEqual(["2027-01-11", "2027-01-04", "2026-12-28"]);
  });

  it("skips invalid week keys and stops when weeks are not seven days apart", () => {
    const weeks = {
      "not-a-date": { completed: ["bad"], in_progress: [], planned: [] },
      "2026-12-02": { completed: ["midweek"], in_progress: [], planned: [] },
      "2026-12-08": { completed: ["later"], in_progress: [], planned: [] },
    };
    expect(weekPeriodsWithStatusData(weeks)).toEqual(["2026-12-08", "2026-12-02"]);
    expect(weeksForStatusPicker(weeks)).toEqual(["2026-12-08"]);
  });
});

describe("defaultSelectedStatusWeek", () => {
  it("defaults to the latest week with content", () => {
    const weeks = {
      "2026-11-24": { completed: ["x"], in_progress: [], planned: [] },
      "2026-12-08": { completed: ["y"], in_progress: [], planned: [] },
    };
    expect(defaultSelectedStatusWeek(weeks)).toBe("2026-12-08");
  });

  it("returns null when empty", () => {
    expect(defaultSelectedStatusWeek({})).toBeNull();
  });
});
