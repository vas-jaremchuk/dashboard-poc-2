import { describe, expect, it, vi } from "vitest";
import {
  emptyWeeklyData,
  getWeeklyData,
  parseStatusLines,
  type StoredWidgetWeek,
  saveWeeklyData,
  type WeeklyDataDeps,
  type WeeklyDataFormInput,
} from "./weekly-data";
import {
  INVALID_HOURS_MESSAGE,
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
  statusCompleted: "",
  statusInProgress: "",
  statusPlanned: "",
};

function makeDeps(overrides: Partial<WeeklyDataDeps> = {}): WeeklyDataDeps {
  return {
    now: () => NOW,
    getRows: vi.fn(async () => []),
    dashboardExists: vi.fn(async () => true),
    upsertWeeklyData: vi.fn(async () => {}),
    ...overrides,
  };
}

describe("getWeeklyData", () => {
  it("returns empty data when the week has no rows", async () => {
    const deps = makeDeps();
    const data = await getWeeklyData(DASHBOARD_ID, WEEK, deps);

    expect(data).toEqual(emptyWeeklyData());
    expect(deps.getRows).toHaveBeenCalledWith(DASHBOARD_ID, WEEK);
  });

  it("parses stored Hours and Status rows, keeping zero as zero", async () => {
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
    const deps = makeDeps({ getRows: vi.fn(async () => rows) });

    await expect(getWeeklyData(DASHBOARD_ID, WEEK, deps)).resolves.toEqual({
      hours: { development: 0, strategy_design: 12.5, total: 12.5 },
      status: {
        completed: ["Shipped v1"],
        in_progress: [],
        planned: ["Roadmap review"],
      },
    });
  });

  it("falls back to empty data for malformed rows without losing the other section", async () => {
    const malformedRows: StoredWidgetWeek[] = [
      { widgetType: "hours", data: { development: -1, strategy_design: 2, total: 1 } },
      {
        widgetType: "status",
        data: { completed: ["Done"], in_progress: [], planned: [] },
      },
    ];
    const deps = makeDeps({ getRows: vi.fn(async () => malformedRows) });

    await expect(getWeeklyData(DASHBOARD_ID, WEEK, deps)).resolves.toEqual({
      hours: { development: null, strategy_design: null, total: null },
      status: { completed: ["Done"], in_progress: [], planned: [] },
    });

    const otherRows: StoredWidgetWeek[] = [
      { widgetType: "hours", data: { development: 4, strategy_design: null, total: null } },
      { widgetType: "status", data: null },
    ];
    const other = makeDeps({ getRows: vi.fn(async () => otherRows) });
    await expect(getWeeklyData(DASHBOARD_ID, WEEK, other)).resolves.toEqual({
      hours: { development: 4, strategy_design: null, total: null },
      status: { completed: [], in_progress: [], planned: [] },
    });
  });

  it("returns empty data without querying for an invalid dashboard id or non-Monday week", async () => {
    const deps = makeDeps();
    await expect(getWeeklyData("not-a-uuid", WEEK, deps)).resolves.toEqual(emptyWeeklyData());
    await expect(getWeeklyData(DASHBOARD_ID, "2026-12-22", deps)).resolves.toEqual(emptyWeeklyData());
    expect(deps.getRows).not.toHaveBeenCalled();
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
  it("stores Hours and Status Updates together in one upsert call", async () => {
    const deps = makeDeps();
    const result = await saveWeeklyData(
      DASHBOARD_ID,
      WEEK,
      {
        hoursDevelopment: " 12.5 ",
        hoursStrategyDesign: "0",
        hoursTotal: "12.5",
        statusCompleted: " Shipped v1 \n\n Fixed bug \n",
        statusInProgress: "Reviewing PR ",
        statusPlanned: "[Roadmap](https://example.com)",
      },
      deps,
    );

    const hours = { development: 12.5, strategy_design: 0, total: 12.5 };
    const status = {
      completed: ["Shipped v1", "Fixed bug"],
      in_progress: ["Reviewing PR"],
      planned: ["[Roadmap](https://example.com)"],
    };
    expect(result).toEqual({ ok: true, data: { hours, status } });
    expect(deps.dashboardExists).toHaveBeenCalledWith(DASHBOARD_ID);
    expect(deps.upsertWeeklyData).toHaveBeenCalledTimes(1);
    expect(deps.upsertWeeklyData).toHaveBeenCalledWith({
      dashboardId: DASHBOARD_ID,
      weekStart: WEEK,
      hours,
      status,
      now: NOW,
    });
  });

  it("stores blank hours as null and saves Hours only when status is empty", async () => {
    const deps = makeDeps();
    const result = await saveWeeklyData(
      DASHBOARD_ID,
      WEEK,
      {
        hoursDevelopment: "   ",
        hoursStrategyDesign: "",
        hoursTotal: " ",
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
        status: { completed: [], in_progress: [], planned: [] },
      },
    });
    expect(deps.upsertWeeklyData).toHaveBeenCalledTimes(1);
    expect(deps.upsertWeeklyData).toHaveBeenCalledWith({
      dashboardId: DASHBOARD_ID,
      weekStart: WEEK,
      hours: { development: null, strategy_design: null, total: null },
      status: null,
      now: NOW,
    });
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
        status: { completed: [], in_progress: [], planned: ["Plan A", "Plan B"] },
      },
    });
    expect(deps.upsertWeeklyData).toHaveBeenCalledWith(
      expect.objectContaining({
        status: { completed: [], in_progress: [], planned: ["Plan A", "Plan B"] },
      }),
    );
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
          status: { completed: [], in_progress: [], planned: [] },
        },
      });
      expect(deps.upsertWeeklyData).toHaveBeenCalledTimes(1);
    }
  });

  it("rejects invalid hours next to the field and writes nothing", async () => {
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

  it("reports all invalid hours fields together and writes nothing", async () => {
    const deps = makeDeps();
    const result = await saveWeeklyData(
      DASHBOARD_ID,
      WEEK,
      {
        ...EMPTY_FORM,
        hoursDevelopment: "-1",
        hoursStrategyDesign: "nope",
        hoursTotal: "1,5",
      },
      deps,
    );

    expect(result).toEqual({
      ok: false,
      fieldErrors: {
        hoursDevelopment: INVALID_HOURS_MESSAGE,
        hoursStrategyDesign: INVALID_HOURS_MESSAGE,
        hoursTotal: INVALID_HOURS_MESSAGE,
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
