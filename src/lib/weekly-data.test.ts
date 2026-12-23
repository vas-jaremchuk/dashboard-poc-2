import { describe, expect, it, vi } from "vitest";
import { INVALID_STATUS_LINK_MESSAGE, STATUS_REQUIRED_MESSAGE } from "./status-messages";
import {
  emptyWeeklyData,
  getWeeklyData,
  parseStatusLines,
  type StoredWidgetMonth,
  type StoredWidgetQuarter,
  type StoredWidgetWeek,
  saveWeeklyData,
  type WeeklyDataDeps,
  type WeeklyDataFormInput,
} from "./weekly-data";
import {
  HOURS_TOTAL_MISMATCH_MESSAGE,
  INVALID_DB_HOURS_MESSAGE,
  INVALID_HOURS_MESSAGE,
  INVALID_REMAINING_HOURS_MESSAGE,
  INVALID_WEEK_MESSAGE,
  WEEKLY_DASHBOARD_NOT_FOUND_MESSAGE,
} from "./weekly-messages";

const NOW = new Date("2026-12-21T09:00:00.000Z");
const DASHBOARD_ID = "11111111-1111-4111-8111-111111111111";
const WEEK = "2026-12-21";

const EMPTY_FORM: WeeklyDataFormInput = {
  hoursDevelopment: "",
  hoursStrategyDesign: "",
  hoursTotal: "",
  monthDevelopment: "",
  monthStrategyDesign: "",
  monthTotal: "",
  quarterDevelopment: "",
  quarterStrategyDesign: "",
  quarterTotal: "",
  retainerPurchased: "",
  additionalApproved: "",
  available: "",
  used: "",
  remaining: "",
  statusCompleted: "",
  statusInProgress: "",
  statusPlanned: "",
};

function makeDeps(overrides: Partial<WeeklyDataDeps> = {}): WeeklyDataDeps {
  return {
    now: () => NOW,
    getRows: vi.fn(async () => []),
    getMonthRow: vi.fn(async () => null),
    getQuarterRow: vi.fn(async () => null),
    dashboardExists: vi.fn(async () => true),
    hasStatusUpdate: vi.fn(async () => false),
    upsertWeeklyData: vi.fn(async () => {}),
    ...overrides,
  };
}

describe("getWeeklyData", () => {
  it("returns empty data when the week, month and quarter have no rows", async () => {
    const deps = makeDeps();
    const data = await getWeeklyData(DASHBOARD_ID, WEEK, deps);

    expect(data).toEqual(emptyWeeklyData());
    expect(deps.getRows).toHaveBeenCalledWith(DASHBOARD_ID, WEEK);
    expect(deps.getMonthRow).toHaveBeenCalledWith(DASHBOARD_ID, "2026-12-01");
    expect(deps.getQuarterRow).toHaveBeenCalledWith(DASHBOARD_ID, "2026-10-01");
  });

  it("parses stored Hours, Status, Month and Quarter rows, keeping zero as zero", async () => {
    const rows: StoredWidgetWeek[] = [
      { widgetType: "hours", data: { development: 0, strategy_design: 12.5, total: 12.5 } },
      {
        widgetType: "status",
        data: {
          completed: ["Shipped v1"],
          in_progress: [],
          planned: ["Roadmap review"],
        },
      },
    ];
    const month: StoredWidgetMonth = {
      development: 20,
      strategy_design: 0,
      total: 20,
      retainerPurchased: 40,
      additionalApproved: 5,
      available: 45,
      used: 20,
      remaining: 25,
    };
    const quarter: StoredWidgetQuarter = { development: 10, strategy_design: 2.5, total: 12.5 };
    const deps = makeDeps({
      getRows: vi.fn(async () => rows),
      getMonthRow: vi.fn(async () => month),
      getQuarterRow: vi.fn(async () => quarter),
    });

    await expect(getWeeklyData(DASHBOARD_ID, WEEK, deps)).resolves.toEqual({
      hours: { development: 0, strategy_design: 12.5, total: 12.5 },
      month: {
        development: 20,
        strategy_design: 0,
        total: 20,
        retainerPurchased: 40,
        additionalApproved: 5,
        available: 45,
        used: 20,
        remaining: 25,
      },
      quarter: { development: 10, strategy_design: 2.5, total: 12.5 },
      status: {
        completed: ["Shipped v1"],
        in_progress: [],
        planned: ["Roadmap review"],
      },
    });
  });

  it("loads the same month and quarter values for every week in the period", async () => {
    const monthRow: StoredWidgetMonth = {
      development: 10,
      strategy_design: 2,
      total: 12,
      retainerPurchased: 40,
      additionalApproved: null,
      available: 40,
      used: 12,
      remaining: 28,
    };
    const quarterRow: StoredWidgetQuarter = { development: 30, strategy_design: null, total: 30 };
    const deps = makeDeps({
      getMonthRow: vi.fn(async (_dashboardId: string, month: string) =>
        month === "2026-12-01" ? monthRow : null,
      ),
      getQuarterRow: vi.fn(async (_dashboardId: string, quarter: string) =>
        quarter === "2026-10-01" || quarter === "2027-01-01" ? quarterRow : null,
      ),
    });

    for (const week of ["2026-11-30", "2026-12-07", "2026-12-21", "2026-12-28"]) {
      const data = await getWeeklyData(DASHBOARD_ID, week, deps);
      if (week === "2026-11-30") {
        // The week starts in November even though its Sunday is in December.
        expect(data.month).toEqual(emptyWeeklyData().month);
      } else {
        expect(data.month).toEqual(monthRow);
      }
      expect(data.quarter).toEqual(quarterRow);
    }
    expect(deps.getMonthRow).toHaveBeenCalledWith(DASHBOARD_ID, "2026-11-01");
    expect(deps.getMonthRow).toHaveBeenCalledWith(DASHBOARD_ID, "2026-12-01");
    expect(deps.getQuarterRow).toHaveBeenCalledWith(DASHBOARD_ID, "2026-10-01");

    const january = await getWeeklyData(DASHBOARD_ID, "2027-01-04", deps);
    expect(january.month).toEqual(emptyWeeklyData().month);
    expect(january.quarter).toEqual(quarterRow);
    expect(deps.getMonthRow).toHaveBeenCalledWith(DASHBOARD_ID, "2027-01-01");
    expect(deps.getQuarterRow).toHaveBeenCalledWith(DASHBOARD_ID, "2027-01-01");
  });

  it("falls back to empty data for malformed rows without losing the other sections", async () => {
    const malformedRows: StoredWidgetWeek[] = [
      { widgetType: "hours", data: { development: -1, strategy_design: 2, total: 1 } },
      {
        widgetType: "status",
        data: { completed: ["Done"], in_progress: [], planned: [] },
      },
    ];
    const deps = makeDeps({
      getRows: vi.fn(async () => malformedRows),
      getMonthRow: vi.fn(async () => ({
        development: 1,
        strategy_design: 2,
        total: 3,
        retainerPurchased: -1,
        additionalApproved: 4,
        available: null,
        used: null,
        remaining: null,
      })),
      getQuarterRow: vi.fn(async () => ({ development: 1, strategy_design: -2, total: 0 })),
    });

    await expect(getWeeklyData(DASHBOARD_ID, WEEK, deps)).resolves.toEqual({
      hours: { development: null, strategy_design: null, total: null },
      month: emptyWeeklyData().month,
      quarter: { development: null, strategy_design: null, total: null },
      status: { completed: ["Done"], in_progress: [], planned: [] },
    });

    const otherRows: StoredWidgetWeek[] = [
      { widgetType: "hours", data: { development: 4, strategy_design: null, total: null } },
      { widgetType: "status", data: null },
    ];
    const other = makeDeps({
      getRows: vi.fn(async () => otherRows),
      getMonthRow: vi.fn(async () => ({
        development: null,
        strategy_design: null,
        total: null,
        retainerPurchased: "oops",
        additionalApproved: null,
        available: null,
        used: null,
        remaining: null,
      })),
    });
    await expect(getWeeklyData(DASHBOARD_ID, WEEK, other)).resolves.toEqual({
      hours: { development: 4, strategy_design: null, total: null },
      month: emptyWeeklyData().month,
      quarter: emptyWeeklyData().quarter,
      status: { completed: [], in_progress: [], planned: [] },
    });
  });

  it("returns empty data without querying for an invalid dashboard id or non-Monday week", async () => {
    const deps = makeDeps();
    await expect(getWeeklyData("not-a-uuid", WEEK, deps)).resolves.toEqual(emptyWeeklyData());
    await expect(getWeeklyData(DASHBOARD_ID, "2026-12-22", deps)).resolves.toEqual(emptyWeeklyData());
    expect(deps.getRows).not.toHaveBeenCalled();
    expect(deps.getMonthRow).not.toHaveBeenCalled();
    expect(deps.getQuarterRow).not.toHaveBeenCalled();
  });
});

describe("parseStatusLines", () => {
  it("trims each line, drops blank lines and keeps link syntax verbatim", () => {
    expect(
      parseStatusLines("  Shipped v1  \n\n   - Fixed bug\r\n[Doc](https://example.com/a) \n   "),
    ).toEqual(["Shipped v1", "- Fixed bug", "[Doc](https://example.com/a)"]);
    expect(parseStatusLines("   \n\t\n")).toEqual([]);
  });
});

describe("saveWeeklyData", () => {
  it("stores Hours, Status Updates, Month and Quarter together in one upsert call", async () => {
    const deps = makeDeps();
    const result = await saveWeeklyData(
      DASHBOARD_ID,
      WEEK,
      {
        hoursDevelopment: " 12.5 ",
        hoursStrategyDesign: "0",
        hoursTotal: "12.5",
        monthDevelopment: "20",
        monthStrategyDesign: "5.25",
        monthTotal: "25.25",
        quarterDevelopment: "40",
        quarterStrategyDesign: "10",
        quarterTotal: "50",
        retainerPurchased: "0",
        additionalApproved: " 7.25 ",
        available: "7.25",
        used: "2",
        remaining: "5.25",
        statusCompleted: " Shipped v1 \n\n Fixed bug \n",
        statusInProgress: "Reviewing PR ",
        statusPlanned: "[Roadmap](https://example.com)",
      },
      deps,
    );

    const hours = { development: 12.5, strategy_design: 0, total: 12.5 };
    const monthData = {
      development: 20,
      strategy_design: 5.25,
      total: 25.25,
      retainerPurchased: 0,
      additionalApproved: 7.25,
      available: 7.25,
      used: 2,
      remaining: 5.25,
    };
    const quarterData = { development: 40, strategy_design: 10, total: 50 };
    const status = {
      completed: ["Shipped v1", "Fixed bug"],
      in_progress: ["Reviewing PR"],
      planned: ["[Roadmap](https://example.com)"],
    };
    expect(result).toEqual({
      ok: true,
      data: { hours, month: monthData, quarter: quarterData, status },
    });
    expect(deps.dashboardExists).toHaveBeenCalledWith(DASHBOARD_ID);
    expect(deps.upsertWeeklyData).toHaveBeenCalledTimes(1);
    expect(deps.upsertWeeklyData).toHaveBeenCalledWith({
      dashboardId: DASHBOARD_ID,
      weekStart: WEEK,
      month: "2026-12-01",
      quarter: "2026-10-01",
      hours,
      monthData,
      quarterData,
      status,
      now: NOW,
    });
  });

  it("stores blank fields as null and saves Hours only when status is empty for a week without an update", async () => {
    const deps = makeDeps();
    const result = await saveWeeklyData(
      DASHBOARD_ID,
      WEEK,
      {
        ...EMPTY_FORM,
        hoursDevelopment: "   ",
        hoursStrategyDesign: "",
        hoursTotal: " ",
        monthDevelopment: " ",
        monthStrategyDesign: "",
        monthTotal: "   ",
        quarterDevelopment: "",
        quarterStrategyDesign: " ",
        quarterTotal: "",
        retainerPurchased: " ",
        additionalApproved: "",
        available: " ",
        used: "",
        remaining: " ",
        statusCompleted: "  \n\t\n",
        statusInProgress: "",
        statusPlanned: "\n",
      },
      deps,
    );

    expect(result).toEqual({
      ok: true,
      data: {
        hours: { development: null, strategy_design: null, total: null },
        month: emptyWeeklyData().month,
        quarter: emptyWeeklyData().quarter,
        status: { completed: [], in_progress: [], planned: [] },
      },
    });
    expect(deps.hasStatusUpdate).toHaveBeenCalledWith(DASHBOARD_ID, WEEK);
    expect(deps.upsertWeeklyData).toHaveBeenCalledTimes(1);
    expect(deps.upsertWeeklyData).toHaveBeenCalledWith({
      dashboardId: DASHBOARD_ID,
      weekStart: WEEK,
      month: "2026-12-01",
      quarter: "2026-10-01",
      hours: { development: null, strategy_design: null, total: null },
      monthData: emptyWeeklyData().month,
      quarterData: emptyWeeklyData().quarter,
      status: null,
      now: NOW,
    });
  });

  it("refuses an all-empty status update when the week already has a status row", async () => {
    const deps = makeDeps({ hasStatusUpdate: vi.fn(async () => true) });
    const result = await saveWeeklyData(DASHBOARD_ID, WEEK, { ...EMPTY_FORM, hoursDevelopment: "12" }, deps);

    expect(result).toEqual({
      ok: false,
      fieldErrors: {
        statusCompleted: STATUS_REQUIRED_MESSAGE,
        statusInProgress: STATUS_REQUIRED_MESSAGE,
        statusPlanned: STATUS_REQUIRED_MESSAGE,
      },
    });
    expect(deps.hasStatusUpdate).toHaveBeenCalledWith(DASHBOARD_ID, WEEK);
    expect(deps.upsertWeeklyData).not.toHaveBeenCalled();
  });

  it("accepts partial status updates and stores the present fields", async () => {
    const deps = makeDeps();
    const result = await saveWeeklyData(
      DASHBOARD_ID,
      WEEK,
      { ...EMPTY_FORM, statusPlanned: "Plan A\nPlan B" },
      deps,
    );

    expect(result).toEqual({
      ok: true,
      data: {
        hours: { development: null, strategy_design: null, total: null },
        month: emptyWeeklyData().month,
        quarter: emptyWeeklyData().quarter,
        status: { completed: [], in_progress: [], planned: ["Plan A", "Plan B"] },
      },
    });
    expect(deps.hasStatusUpdate).not.toHaveBeenCalled();
    expect(deps.upsertWeeklyData).toHaveBeenCalledWith(
      expect.objectContaining({
        status: { completed: [], in_progress: [], planned: ["Plan A", "Plan B"] },
      }),
    );
  });

  it("accepts two filled status fields and one empty field", async () => {
    const deps = makeDeps({ hasStatusUpdate: vi.fn(async () => true) });
    const result = await saveWeeklyData(
      DASHBOARD_ID,
      WEEK,
      { ...EMPTY_FORM, statusCompleted: "Done", statusInProgress: "Working" },
      deps,
    );

    expect(result).toEqual({
      ok: true,
      data: {
        hours: { development: null, strategy_design: null, total: null },
        month: emptyWeeklyData().month,
        quarter: emptyWeeklyData().quarter,
        status: { completed: ["Done"], in_progress: ["Working"], planned: [] },
      },
    });
    expect(deps.upsertWeeklyData).toHaveBeenCalledWith(
      expect.objectContaining({
        status: { completed: ["Done"], in_progress: ["Working"], planned: [] },
      }),
    );
  });

  it("rejects invalid status links next to the field and writes nothing", async () => {
    const deps = makeDeps();
    const result = await saveWeeklyData(
      DASHBOARD_ID,
      WEEK,
      {
        ...EMPTY_FORM,
        statusCompleted: "[a](javascript:alert(1))",
        statusInProgress: "[b](ftp://files.example)",
        statusPlanned: "[c](mailto:a@example.com)",
      },
      deps,
    );

    expect(result).toEqual({
      ok: false,
      fieldErrors: {
        statusCompleted: INVALID_STATUS_LINK_MESSAGE,
        statusInProgress: INVALID_STATUS_LINK_MESSAGE,
        statusPlanned: INVALID_STATUS_LINK_MESSAGE,
      },
    });
    expect(deps.dashboardExists).not.toHaveBeenCalled();
    expect(deps.hasStatusUpdate).not.toHaveBeenCalled();
    expect(deps.upsertWeeklyData).not.toHaveBeenCalled();
  });

  it("accepts http and https links in status lines", async () => {
    const deps = makeDeps();
    const result = await saveWeeklyData(
      DASHBOARD_ID,
      WEEK,
      {
        ...EMPTY_FORM,
        statusPlanned:
          "[Doc](https://example.com)\n[Local](http://localhost:3000)\n[Wiki](https://en.wikipedia.org/wiki/Foo_(bar))",
      },
      deps,
    );

    expect(result).toMatchObject({
      ok: true,
      data: {
        status: {
          planned: [
            "[Doc](https://example.com)",
            "[Local](http://localhost:3000)",
            "[Wiki](https://en.wikipedia.org/wiki/Foo_(bar))",
          ],
        },
      },
    });
    expect(deps.upsertWeeklyData).toHaveBeenCalledTimes(1);
  });

  it("derives the month and quarter from the chosen week's Monday across boundaries", async () => {
    const cases = [
      ["2026-11-30", "2026-11-01", "2026-10-01"],
      ["2026-12-28", "2026-12-01", "2026-10-01"],
      ["2027-01-04", "2027-01-01", "2027-01-01"],
    ] as const;

    for (const [week, month, quarter] of cases) {
      const deps = makeDeps();
      const result = await saveWeeklyData(
        DASHBOARD_ID,
        week,
        { ...EMPTY_FORM, retainerPurchased: "10" },
        deps,
      );

      expect(result.ok).toBe(true);
      expect(deps.upsertWeeklyData).toHaveBeenCalledWith(
        expect.objectContaining({ weekStart: week, month, quarter }),
      );
    }
  });

  it("accepts zero and decimal hours values", async () => {
    const cases = [
      ["0", 0],
      ["0.5", 0.5],
      [".5", 0.5],
      ["12.", 12],
      ["99999.99", 99999.99],
    ] as const;

    for (const [raw, expected] of cases) {
      const deps = makeDeps();
      const result = await saveWeeklyData(DASHBOARD_ID, WEEK, { ...EMPTY_FORM, hoursDevelopment: raw }, deps);

      expect(result).toEqual({
        ok: true,
        data: {
          hours: { development: expected, strategy_design: null, total: null },
          month: emptyWeeklyData().month,
          quarter: emptyWeeklyData().quarter,
          status: { completed: [], in_progress: [], planned: [] },
        },
      });
      expect(deps.upsertWeeklyData).toHaveBeenCalledTimes(1);
    }
  });

  it("accepts numeric(7, 2) boundary values and negative remaining", async () => {
    const deps = makeDeps();
    const result = await saveWeeklyData(
      DASHBOARD_ID,
      WEEK,
      {
        ...EMPTY_FORM,
        monthDevelopment: "99999.99",
        monthStrategyDesign: "0.01",
        monthTotal: "100000",
        quarterDevelopment: ".5",
        quarterStrategyDesign: "12.",
        quarterTotal: "12.5",
        retainerPurchased: "0",
        additionalApproved: "99999.99",
        available: "99999.99",
        used: "0",
        remaining: "-12.5",
      },
      deps,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors).toEqual({ monthTotal: INVALID_DB_HOURS_MESSAGE });
    }
    expect(deps.upsertWeeklyData).not.toHaveBeenCalled();

    const valid = await saveWeeklyData(
      DASHBOARD_ID,
      WEEK,
      {
        ...EMPTY_FORM,
        monthDevelopment: "99999.98",
        monthStrategyDesign: "0.01",
        monthTotal: "99999.99",
        quarterDevelopment: ".5",
        quarterStrategyDesign: "12.",
        quarterTotal: "12.5",
        retainerPurchased: "0",
        additionalApproved: "99999.99",
        available: "99999.99",
        used: "0",
        remaining: "-99999.99",
      },
      makeDeps(),
    );
    expect(valid).toMatchObject({
      ok: true,
      data: {
        month: {
          development: 99999.98,
          strategy_design: 0.01,
          total: 99999.99,
          retainerPurchased: 0,
          additionalApproved: 99999.99,
          available: 99999.99,
          used: 0,
          remaining: -99999.99,
        },
        quarter: { development: 0.5, strategy_design: 12, total: 12.5 },
      },
    });
  });

  describe("total checks", () => {
    it("accepts equal totals using exact decimal arithmetic including 0.1 + 0.2 = 0.3", async () => {
      const deps = makeDeps();
      const result = await saveWeeklyData(
        DASHBOARD_ID,
        WEEK,
        {
          ...EMPTY_FORM,
          hoursDevelopment: "0.1",
          hoursStrategyDesign: "0.2",
          hoursTotal: "0.3",
          monthDevelopment: "10.1",
          monthStrategyDesign: "0.2",
          monthTotal: "10.3",
          quarterDevelopment: "0",
          quarterStrategyDesign: "2",
          quarterTotal: "2.00",
        },
        deps,
      );

      expect(result.ok).toBe(true);
      expect(deps.upsertWeeklyData).toHaveBeenCalledTimes(1);
    });

    it("counts an empty category as 0 and skips an empty total", async () => {
      const deps = makeDeps();
      const result = await saveWeeklyData(
        DASHBOARD_ID,
        WEEK,
        {
          ...EMPTY_FORM,
          hoursDevelopment: "",
          hoursStrategyDesign: "4",
          hoursTotal: "4",
          monthDevelopment: "2.5",
          monthStrategyDesign: "",
          monthTotal: "2.5",
          quarterDevelopment: "3",
          quarterStrategyDesign: "1",
          quarterTotal: "",
        },
        deps,
      );

      expect(result.ok).toBe(true);
      expect(deps.upsertWeeklyData).toHaveBeenCalledTimes(1);
    });

    it("returns an error next to the total when it does not match and writes nothing", async () => {
      const cases = [
        {
          field: "hoursTotal",
          development: "hoursDevelopment",
          strategy: "hoursStrategyDesign",
          total: "hoursTotal",
        },
        {
          field: "monthTotal",
          development: "monthDevelopment",
          strategy: "monthStrategyDesign",
          total: "monthTotal",
        },
        {
          field: "quarterTotal",
          development: "quarterDevelopment",
          strategy: "quarterStrategyDesign",
          total: "quarterTotal",
        },
      ] as const;

      for (const entry of cases) {
        const deps = makeDeps();
        const result = await saveWeeklyData(
          DASHBOARD_ID,
          WEEK,
          {
            ...EMPTY_FORM,
            [entry.development]: "1",
            [entry.strategy]: "2",
            [entry.total]: "4",
          },
          deps,
        );

        expect(result).toEqual({
          ok: false,
          fieldErrors: { [entry.field]: HOURS_TOTAL_MISMATCH_MESSAGE },
        });
        expect(deps.dashboardExists).not.toHaveBeenCalled();
        expect(deps.upsertWeeklyData).not.toHaveBeenCalled();
      }
    });

    it("reports mismatches for all three periods together", async () => {
      const deps = makeDeps();
      const result = await saveWeeklyData(
        DASHBOARD_ID,
        WEEK,
        {
          ...EMPTY_FORM,
          hoursDevelopment: "0.1",
          hoursStrategyDesign: "0.2",
          hoursTotal: "0.4",
          monthDevelopment: "5",
          monthStrategyDesign: "5",
          monthTotal: "11",
          quarterDevelopment: "0",
          quarterStrategyDesign: "0",
          quarterTotal: "1",
        },
        deps,
      );

      expect(result).toEqual({
        ok: false,
        fieldErrors: {
          hoursTotal: HOURS_TOTAL_MISMATCH_MESSAGE,
          monthTotal: HOURS_TOTAL_MISMATCH_MESSAGE,
          quarterTotal: HOURS_TOTAL_MISMATCH_MESSAGE,
        },
      });
      expect(deps.dashboardExists).not.toHaveBeenCalled();
      expect(deps.upsertWeeklyData).not.toHaveBeenCalled();
    });
  });

  it("rejects invalid weekly hours next to the field and writes nothing", async () => {
    const invalidValues = ["-1", "abc", "1e3", "1,5", "NaN", "Infinity", "--2", "1.2.3"];

    for (const invalid of invalidValues) {
      const deps = makeDeps();
      const result = await saveWeeklyData(
        DASHBOARD_ID,
        WEEK,
        { ...EMPTY_FORM, hoursDevelopment: invalid, hoursStrategyDesign: "4" },
        deps,
      );

      expect(result).toEqual({
        ok: false,
        fieldErrors: { hoursDevelopment: INVALID_HOURS_MESSAGE },
      });
      expect(deps.dashboardExists).not.toHaveBeenCalled();
      expect(deps.upsertWeeklyData).not.toHaveBeenCalled();
    }
  });

  it("rejects invalid month, quarter and retainer values next to the field and writes nothing", async () => {
    const invalidValues = [
      "-1",
      "abc",
      "1e3",
      "1,5",
      "NaN",
      "Infinity",
      "--2",
      "1.2.3",
      "1.234",
      "0.001",
      "100000",
      "99999.999",
      "100000.00",
    ];

    for (const invalid of invalidValues) {
      for (const field of [
        "monthDevelopment",
        "quarterStrategyDesign",
        "retainerPurchased",
        "additionalApproved",
        "available",
        "used",
      ] as const) {
        const deps = makeDeps();
        const result = await saveWeeklyData(DASHBOARD_ID, WEEK, { ...EMPTY_FORM, [field]: invalid }, deps);

        expect(result).toEqual({
          ok: false,
          fieldErrors: { [field]: INVALID_DB_HOURS_MESSAGE },
        });
        expect(deps.dashboardExists).not.toHaveBeenCalled();
        expect(deps.upsertWeeklyData).not.toHaveBeenCalled();
      }
    }
  });

  it("rejects invalid remaining values but accepts negative numbers", async () => {
    const invalidValues = ["abc", "1e3", "1,5", "--2", "1.234", "100000", "-100000", "-99999.999"];

    for (const invalid of invalidValues) {
      const deps = makeDeps();
      const result = await saveWeeklyData(DASHBOARD_ID, WEEK, { ...EMPTY_FORM, remaining: invalid }, deps);

      expect(result).toEqual({
        ok: false,
        fieldErrors: { remaining: INVALID_REMAINING_HOURS_MESSAGE },
      });
      expect(deps.dashboardExists).not.toHaveBeenCalled();
      expect(deps.upsertWeeklyData).not.toHaveBeenCalled();
    }

    const deps = makeDeps();
    const result = await saveWeeklyData(DASHBOARD_ID, WEEK, { ...EMPTY_FORM, remaining: "-12.5" }, deps);
    expect(result).toMatchObject({ ok: true, data: { month: { remaining: -12.5 } } });
    expect(deps.upsertWeeklyData).toHaveBeenCalledTimes(1);
  });

  it("reports all invalid fields together and writes nothing", async () => {
    const deps = makeDeps();
    const result = await saveWeeklyData(
      DASHBOARD_ID,
      WEEK,
      {
        ...EMPTY_FORM,
        hoursDevelopment: "-1",
        hoursStrategyDesign: "nope",
        hoursTotal: "1,5",
        monthDevelopment: "1.234",
        quarterTotal: "-2",
        retainerPurchased: "99999.999",
        remaining: "-100000",
      },
      deps,
    );

    expect(result).toEqual({
      ok: false,
      fieldErrors: {
        hoursDevelopment: INVALID_HOURS_MESSAGE,
        hoursStrategyDesign: INVALID_HOURS_MESSAGE,
        hoursTotal: INVALID_HOURS_MESSAGE,
        monthDevelopment: INVALID_DB_HOURS_MESSAGE,
        quarterTotal: INVALID_DB_HOURS_MESSAGE,
        retainerPurchased: INVALID_DB_HOURS_MESSAGE,
        remaining: INVALID_REMAINING_HOURS_MESSAGE,
      },
    });
    expect(deps.dashboardExists).not.toHaveBeenCalled();
    expect(deps.upsertWeeklyData).not.toHaveBeenCalled();
  });

  it("refuses an invalid dashboard id without touching the database", async () => {
    const deps = makeDeps();
    const result = await saveWeeklyData("not-a-uuid", WEEK, EMPTY_FORM, deps);

    expect(result).toEqual({
      ok: false,
      fieldErrors: {},
      error: WEEKLY_DASHBOARD_NOT_FOUND_MESSAGE,
    });
    expect(deps.dashboardExists).not.toHaveBeenCalled();
    expect(deps.upsertWeeklyData).not.toHaveBeenCalled();
  });

  it("refuses a missing or non-Monday week without touching the database", async () => {
    for (const week of ["", "not-a-date", "2026-12-22", "2026-12-21T00:00:00.000Z"]) {
      const deps = makeDeps();
      const result = await saveWeeklyData(DASHBOARD_ID, week, EMPTY_FORM, deps);

      expect(result).toEqual({ ok: false, fieldErrors: {}, error: INVALID_WEEK_MESSAGE });
      expect(deps.dashboardExists).not.toHaveBeenCalled();
      expect(deps.upsertWeeklyData).not.toHaveBeenCalled();
    }
  });

  it("refuses to save when the dashboard no longer exists", async () => {
    const deps = makeDeps({ dashboardExists: vi.fn(async () => false) });
    const result = await saveWeeklyData(DASHBOARD_ID, WEEK, EMPTY_FORM, deps);

    expect(result).toEqual({
      ok: false,
      fieldErrors: {},
      error: WEEKLY_DASHBOARD_NOT_FOUND_MESSAGE,
    });
    expect(deps.dashboardExists).toHaveBeenCalledWith(DASHBOARD_ID);
    expect(deps.upsertWeeklyData).not.toHaveBeenCalled();
  });
});
