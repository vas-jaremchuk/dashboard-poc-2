import { describe, expect, it } from "vitest";
import { statusWeekHasContent } from "./status";
import { buildStatusData, getStatusData } from "./status-data";

describe("buildStatusData", () => {
  it("parses valid rows and treats invalid JSON as empty lists", () => {
    const data = buildStatusData([
      {
        weekStart: "2026-12-01",
        data: { completed: ["Done"], in_progress: [], planned: [] },
      },
      {
        weekStart: "2026-12-08",
        data: { completed: "not-an-array", in_progress: [], planned: [] },
      },
    ]);

    expect(statusWeekHasContent(data.weeks["2026-12-01"])).toBe(true);
    expect(statusWeekHasContent(data.weeks["2026-12-08"])).toBe(false);
  });
});

describe("getStatusData", () => {
  it("returns empty data for invalid dashboard ids", async () => {
    const data = await getStatusData("not-a-uuid", {
      getStatusWeeks: async () => {
        throw new Error("should not load");
      },
    });
    expect(data).toEqual({ weeks: {} });
  });

  it("loads through injectable deps", async () => {
    const data = await getStatusData("01932e5f-8f3a-7000-8000-000000000001", {
      getStatusWeeks: async () => [
        {
          weekStart: "2026-12-14",
          data: { completed: [], in_progress: ["PR review"], planned: [] },
        },
      ],
    });
    expect(data.weeks["2026-12-14"]?.in_progress).toEqual(["PR review"]);
  });
});
