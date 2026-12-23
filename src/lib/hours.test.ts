import { describe, expect, it } from "vitest";
import {
  defaultHoursTab,
  defaultPeriodForTab,
  formatBarPercent,
  formatHours,
  formatUtilization,
  hoursValuesHasData,
  monthHasData,
  monthPeriodsWithData,
  periodsForTab,
  quarterPeriodsWithData,
  splitBarFractions,
  utilization,
  utilizationBarWidth,
  weekPeriodsWithData,
} from "./hours";
import { buildHoursData } from "./hours-data";
import { emptyHoursData, emptyMonthData, type MonthData } from "./weekly-data";

function month(overrides: Partial<MonthData> = {}): MonthData {
  return { ...emptyMonthData(), ...overrides };
}

describe("utilization", () => {
  it("is used divided by available for a normal value", () => {
    expect(utilization(310.5, 420)).toBeCloseTo(0.7392857, 6);
    expect(formatUtilization(utilization(310.5, 420))).toBe("73.9%");
  });

  it("can go above 100% and is not clamped", () => {
    const value = utilization(436, 400);
    expect(value).toBeCloseTo(1.09, 6);
    expect(formatUtilization(value)).toBe("109.0%");
  });

  it("is empty when available is 0 or missing, or used is missing", () => {
    expect(utilization(120, 0)).toBeNull();
    expect(utilization(120, null)).toBeNull();
    expect(utilization(120, undefined)).toBeNull();
    expect(utilization(null, 400)).toBeNull();
    expect(utilization(undefined, 400)).toBeNull();
    expect(formatUtilization(null)).toBe("—");
  });

  it("shows one decimal place, including zero", () => {
    expect(formatUtilization(0)).toBe("0.0%");
    expect(formatUtilization(0.739)).toBe("73.9%");
    expect(formatUtilization(1)).toBe("100.0%");
    expect(formatUtilization(1.094)).toBe("109.4%");
  });
});

describe("utilization bar", () => {
  it("caps the bar at full for values above 100%", () => {
    expect(utilizationBarWidth(1.09)).toBe("100.0%");
    expect(utilizationBarWidth(0.739)).toBe("73.9%");
  });

  it("is empty at 0.0% when utilization is missing", () => {
    expect(utilizationBarWidth(null)).toBe("0.0%");
    expect(utilizationBarWidth(0)).toBe("0.0%");
  });
});

describe("formatting saved hours", () => {
  it("keeps 0 as 0 and shows empty values as a dash", () => {
    expect(formatHours(0)).toBe("0 h");
    expect(formatHours(null)).toBe("—");
    expect(formatHours(undefined)).toBe("—");
  });

  it("formats whole, decimal and negative values with the h unit", () => {
    expect(formatHours(25)).toBe("25 h");
    expect(formatHours(310.5)).toBe("310.5 h");
    expect(formatHours(77.25)).toBe("77.25 h");
    expect(formatHours(77.256)).toBe("77.256 h");
    expect(formatHours(-36)).toBe("−36 h");
  });
});

describe("saved month and quarter values", () => {
  it("are shown as entered even when they differ from the sum of the weeks", () => {
    const data = buildHoursData(
      [
        { weekStart: "2026-10-05", data: { development: 10, strategy_design: 5, total: 15 } },
        { weekStart: "2026-10-12", data: { development: 10, strategy_design: 5, total: 15 } },
      ],
      [
        {
          month: "2026-10-01",
          development: 208.5,
          strategy_design: 102,
          total: 310.5,
          retainerPurchased: 400,
          additionalApproved: 20,
          available: 420,
          used: 310.5,
          remaining: 109.5,
        },
      ],
      [{ quarter: "2026-10-01", development: 610.25, strategy_design: 295.5, total: 905.75 }],
    );

    expect(data.months["2026-10-01"]?.total).toBe(310.5);
    expect(data.months["2026-10-01"]?.development).toBe(208.5);
    expect(data.months["2026-10-01"]?.strategy_design).toBe(102);
    expect(data.quarters["2026-10-01"]?.total).toBe(905.75);
    expect(weekPeriodsWithData(data.weeks)).toEqual(["2026-10-12", "2026-10-05"]);
  });

  it("uses the saved used and available fields for utilization and remaining as saved", () => {
    const row = month({
      retainerPurchased: 400,
      additionalApproved: 0,
      available: 400,
      used: 436,
      remaining: -36,
    });
    expect(utilization(row.used, row.available)).toBeCloseTo(1.09, 6);
    expect(row.remaining).toBe(-36);
  });
});

describe("period lists and defaults", () => {
  it("counts an entered 0 as data and ignores all-null rows", () => {
    expect(hoursValuesHasData({ development: 0, strategy_design: null, total: null })).toBe(true);
    expect(hoursValuesHasData({ development: null, strategy_design: null, total: 0 })).toBe(true);
    expect(hoursValuesHasData(emptyHoursData())).toBe(false);
    expect(monthHasData(month({ available: 0 }))).toBe(true);
    expect(monthHasData(month({ remaining: 0 }))).toBe(true);
    expect(monthHasData(month())).toBe(false);
  });

  it("lists only saved period rows with data, newest first", () => {
    const weeks = {
      "2026-10-05": { development: 1, strategy_design: 2, total: 3 },
      "2026-12-14": { development: 0, strategy_design: null, total: null },
      "2026-11-02": { development: null, strategy_design: null, total: null },
    };
    const months = {
      "2026-09-01": month({ total: 10 }),
      "2026-11-01": month({ available: 0 }),
      "2026-10-01": month(),
    };
    const quarters = {
      "2026-07-01": { development: 5, strategy_design: null, total: null },
      "2026-10-01": { development: null, strategy_design: null, total: null },
    };

    expect(weekPeriodsWithData(weeks)).toEqual(["2026-12-14", "2026-10-05"]);
    expect(monthPeriodsWithData(months)).toEqual(["2026-11-01", "2026-09-01"]);
    expect(quarterPeriodsWithData(quarters)).toEqual(["2026-07-01"]);
  });

  it("defaults each tab to its latest period with data", () => {
    const weeks = {
      "2026-10-05": { development: 1, strategy_design: 1, total: 2 },
      "2026-12-14": { development: 2, strategy_design: 2, total: 4 },
    };
    const months = {
      "2026-10-01": month({ total: 10 }),
      "2026-12-01": month({ total: 20 }),
    };
    const quarters = {
      "2026-07-01": { development: 1, strategy_design: 1, total: 2 },
      "2026-10-01": { development: 2, strategy_design: 2, total: 4 },
    };

    expect(defaultPeriodForTab("week", weeks, months, quarters)).toBe("2026-12-14");
    expect(defaultPeriodForTab("month", weeks, months, quarters)).toBe("2026-12-01");
    expect(defaultPeriodForTab("quarter", weeks, months, quarters)).toBe("2026-10-01");
    expect(defaultPeriodForTab("week", {}, months, quarters)).toBeNull();
    expect(periodsForTab("month", weeks, months, quarters)).toEqual(["2026-12-01", "2026-10-01"]);
  });

  it("opens the first tab with data (Week, then Month, then Quarter), otherwise Week", () => {
    const monthData = { "2026-11-01": month({ total: 10 }) };
    const quarterData = {
      "2026-10-01": { development: 1, strategy_design: null, total: 1 },
    };
    expect(defaultHoursTab({}, monthData, quarterData)).toBe("month");
    expect(defaultHoursTab({}, {}, quarterData)).toBe("quarter");
    expect(defaultHoursTab({}, {}, {})).toBe("week");
    expect(
      defaultHoursTab(
        { "2026-12-14": { development: 1, strategy_design: 1, total: 2 } },
        monthData,
        quarterData,
      ),
    ).toBe("week");
  });
});

describe("split bar", () => {
  it("uses only the two saved category values", () => {
    expect(splitBarFractions(52.25, 25)).toEqual({
      development: 52.25 / 77.25,
      strategyDesign: 25 / 77.25,
    });
    expect(formatBarPercent(splitBarFractions(52.25, 25).development)).toBe("67.64%");
    expect(formatBarPercent(splitBarFractions(120, null).development)).toBe("100.00%");
    expect(formatBarPercent(splitBarFractions(120, null).strategyDesign)).toBe("0.00%");
  });

  it("is safe when both categories are missing or 0", () => {
    expect(splitBarFractions(null, null)).toEqual({ development: 0, strategyDesign: 0 });
    expect(splitBarFractions(0, 0)).toEqual({ development: 0, strategyDesign: 0 });
  });
});
