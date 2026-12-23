import { describe, expect, it } from "vitest";
import { hoursValuesHasData, monthHasData } from "./hours";
import {
  buildHoursData,
  getHoursData,
  type HoursDataDeps,
  type StoredHoursMonth,
  type StoredHoursQuarter,
  type StoredHoursWeek,
} from "./hours-data";

const DASHBOARD_ID = "11111111-1111-4111-8111-111111111111";

function monthRow(overrides: Partial<StoredHoursMonth> = {}): StoredHoursMonth {
  return {
    month: "2026-11-01",
    development: 208.5,
    strategy_design: 102,
    total: 310.5,
    retainerPurchased: 400,
    additionalApproved: 20,
    available: 420,
    used: 310.5,
    remaining: 109.5,
    ...overrides,
  };
}

function quarterRow(overrides: Partial<StoredHoursQuarter> = {}): StoredHoursQuarter {
  return {
    quarter: "2026-10-01",
    development: 610.25,
    strategy_design: 295.5,
    total: 905.75,
    ...overrides,
  };
}

function makeDeps(overrides: Partial<HoursDataDeps> = {}): HoursDataDeps {
  return {
    getHourWeeks: async () => [],
    getHoursMonths: async () => [],
    getHoursQuarters: async () => [],
    ...overrides,
  };
}

describe("buildHoursData", () => {
  it("parses valid rows and keeps entered zeros as zeros", () => {
    const data = buildHoursData(
      [{ weekStart: "2026-12-14", data: { development: 0, strategy_design: 12.5, total: 12.5 } }],
      [monthRow({ month: "2026-11-01", additionalApproved: 0, available: 0, remaining: -36 })],
      [quarterRow()],
    );

    expect(data.weeks["2026-12-14"]).toEqual({
      development: 0,
      strategy_design: 12.5,
      total: 12.5,
    });
    expect(data.months["2026-11-01"]).toEqual({
      development: 208.5,
      strategy_design: 102,
      total: 310.5,
      retainerPurchased: 400,
      additionalApproved: 0,
      available: 0,
      used: 310.5,
      remaining: -36,
    });
    expect(data.quarters["2026-10-01"]).toEqual({
      development: 610.25,
      strategy_design: 295.5,
      total: 905.75,
    });
  });

  it("treats malformed rows as no data", () => {
    const data = buildHoursData(
      [
        { weekStart: "2026-11-02", data: { development: "bad", strategy_design: null, total: null } },
        { weekStart: "2026-11-09", data: { development: 4, strategy_design: null } },
      ],
      [monthRow({ month: "2026-12-01", used: -1 })],
      [quarterRow({ quarter: "2027-01-01", total: "bad" })],
    );

    expect(hoursValuesHasData(data.weeks["2026-11-02"])).toBe(false);
    expect(hoursValuesHasData(data.weeks["2026-11-09"])).toBe(false);
    expect(monthHasData(data.months["2026-12-01"])).toBe(false);
    expect(hoursValuesHasData(data.quarters["2027-01-01"])).toBe(false);
  });
});

describe("getHoursData", () => {
  it("returns empty data for invalid dashboard ids without querying", async () => {
    const deps = makeDeps({
      getHourWeeks: async () => {
        throw new Error("should not load");
      },
      getHoursMonths: async () => {
        throw new Error("should not load");
      },
      getHoursQuarters: async () => {
        throw new Error("should not load");
      },
    });
    const data = await getHoursData("not-a-uuid", deps);
    expect(data).toEqual({ weeks: {}, months: {}, quarters: {} });
  });

  it("loads weeks, months and quarters through injectable deps", async () => {
    const weekRows: StoredHoursWeek[] = [
      { weekStart: "2026-12-14", data: { development: 2, strategy_design: null, total: 2 } },
    ];
    const calls: string[] = [];
    const data = await getHoursData(
      DASHBOARD_ID,
      makeDeps({
        getHourWeeks: async (id) => {
          calls.push(id);
          return weekRows;
        },
        getHoursMonths: async () => [monthRow()],
        getHoursQuarters: async () => [quarterRow()],
      }),
    );

    expect(calls).toEqual([DASHBOARD_ID]);
    expect(data.weeks["2026-12-14"]).toEqual({
      development: 2,
      strategy_design: null,
      total: 2,
    });
    expect(data.months["2026-11-01"]?.total).toBe(310.5);
    expect(data.quarters["2026-10-01"]?.total).toBe(905.75);
  });
});
