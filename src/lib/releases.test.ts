import { describe, expect, it, vi } from "vitest";
import { DASHBOARD_NOT_FOUND_MESSAGE } from "@/lib/dashboard-messages";
import { easternDateOnly } from "@/lib/eastern-date";
import {
  createRelease,
  deleteRelease,
  formatReleaseDate,
  partitionReleases,
  RELEASE_DATE_REQUIRED_MESSAGE,
  RELEASE_DESCRIPTION_REQUIRED_MESSAGE,
  RELEASE_INVALID_DATE_MESSAGE,
  RELEASE_INVALID_WEBSITE_MESSAGE,
  RELEASE_NOT_FOUND_MESSAGE,
  RELEASE_WEBSITE_REQUIRED_MESSAGE,
  type ReleaseRecord,
  type ReleasesDeps,
  updateRelease,
} from "./releases";

const DASHBOARD_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_DASHBOARD_ID = "22222222-2222-4222-8222-222222222222";
const RELEASE_ID = "33333333-3333-4333-8333-333333333333";

const SAMPLE_RELEASE: ReleaseRecord = {
  id: RELEASE_ID,
  dashboardId: DASHBOARD_ID,
  website: "https://example.com",
  releaseDate: "2026-12-25",
  description: "Holiday launch",
};

function makeDeps(overrides: Partial<ReleasesDeps> = {}): ReleasesDeps {
  return {
    dashboardExists: vi.fn(async () => true),
    listReleases: vi.fn(async () => []),
    getRelease: vi.fn(async () => SAMPLE_RELEASE),
    insertRelease: vi.fn(async (input) => ({
      id: RELEASE_ID,
      dashboardId: input.dashboardId,
      website: input.website,
      releaseDate: input.releaseDate,
      description: input.description,
    })),
    updateReleaseRow: vi.fn(async () => true),
    deleteReleaseRow: vi.fn(async () => true),
    ...overrides,
  };
}

const VALID_INPUT = {
  website: "https://example.com/release",
  releaseDate: "2026-12-21",
  description: "Short description",
};

describe("partitionReleases", () => {
  const today = "2026-12-21";

  it("groups into Upcoming ascending, In Progress today and Completed descending", () => {
    const releasesList: ReleaseRecord[] = [
      { ...SAMPLE_RELEASE, id: "a", releaseDate: "2026-12-30" },
      { ...SAMPLE_RELEASE, id: "b", releaseDate: "2026-12-22" },
      { ...SAMPLE_RELEASE, id: "c", releaseDate: "2026-12-21" },
      { ...SAMPLE_RELEASE, id: "d", releaseDate: "2026-12-01" },
      { ...SAMPLE_RELEASE, id: "e", releaseDate: "2026-11-15" },
      { ...SAMPLE_RELEASE, id: "f", releaseDate: "2026-12-21" },
    ];

    const { upcoming, inProgress, completed } = partitionReleases(releasesList, today);

    expect(upcoming.map((r) => r.id)).toEqual(["b", "a"]);
    expect(inProgress.map((r) => r.id)).toEqual(["c", "f"]);
    expect(completed.map((r) => r.id)).toEqual(["d", "e"]);
  });

  it("orders same-day entries deterministically by id", () => {
    const releasesList: ReleaseRecord[] = [
      { ...SAMPLE_RELEASE, id: "z", releaseDate: "2026-12-30" },
      { ...SAMPLE_RELEASE, id: "a", releaseDate: "2026-12-30" },
      { ...SAMPLE_RELEASE, id: "m", releaseDate: "2026-12-20" },
      { ...SAMPLE_RELEASE, id: "b", releaseDate: "2026-12-20" },
    ];

    const { upcoming, completed } = partitionReleases(releasesList, today);

    expect(upcoming.map((r) => r.id)).toEqual(["a", "z"]);
    expect(completed.map((r) => r.id)).toEqual(["b", "m"]);
  });

  it("returns empty groups when there are no releases", () => {
    expect(partitionReleases([], today)).toEqual({ upcoming: [], inProgress: [], completed: [] });
  });

  it("moves a release forward and back between groups and positions", () => {
    const other: ReleaseRecord = { ...SAMPLE_RELEASE, id: "a", releaseDate: "2026-12-30" };
    const release: ReleaseRecord = { ...SAMPLE_RELEASE, id: "b", releaseDate: "2026-12-10" };

    const initial = partitionReleases([other, release], today);
    expect(initial.upcoming.map((r) => r.id)).toEqual(["a"]);
    expect(initial.inProgress).toEqual([]);
    expect(initial.completed.map((r) => r.id)).toEqual(["b"]);

    // Move forward to a date earlier than the existing upcoming release: first in Upcoming.
    const movedForward = partitionReleases([other, { ...release, releaseDate: "2026-12-25" }], today);
    expect(movedForward.upcoming.map((r) => r.id)).toEqual(["b", "a"]);
    expect(movedForward.inProgress).toEqual([]);
    expect(movedForward.completed).toEqual([]);

    // Move to today: In Progress.
    const movedToToday = partitionReleases([other, { ...release, releaseDate: today }], today);
    expect(movedToToday.upcoming.map((r) => r.id)).toEqual(["a"]);
    expect(movedToToday.inProgress.map((r) => r.id)).toEqual(["b"]);
    expect(movedToToday.completed).toEqual([]);

    // Move back to a date later than an existing completed release: first in Completed.
    const movedBack = partitionReleases(
      [other, { ...release, releaseDate: "2026-12-15" }, { ...other, id: "c", releaseDate: "2026-12-01" }],
      today,
    );
    expect(movedBack.completed.map((r) => r.id)).toEqual(["b", "c"]);
  });
});

describe("Eastern Time today boundaries", () => {
  it("classifies releases using the ET date near midnight in winter (EST)", () => {
    const beforeMidnightEt = new Date("2026-12-21T04:30:00.000Z"); // 2026-12-20 23:30 EST
    const afterMidnightEt = new Date("2026-12-21T05:00:00.000Z"); // 2026-12-21 00:00 EST
    const releasesList: ReleaseRecord[] = [
      { ...SAMPLE_RELEASE, id: "yesterday", releaseDate: "2026-12-20" },
      { ...SAMPLE_RELEASE, id: "today", releaseDate: "2026-12-21" },
      { ...SAMPLE_RELEASE, id: "tomorrow", releaseDate: "2026-12-22" },
    ];

    const first = partitionReleases(releasesList, easternDateOnly(beforeMidnightEt));
    expect(first.upcoming.map((r) => r.id)).toEqual(["today", "tomorrow"]);
    expect(first.inProgress.map((r) => r.id)).toEqual(["yesterday"]);
    expect(first.completed).toEqual([]);

    const second = partitionReleases(releasesList, easternDateOnly(afterMidnightEt));
    expect(second.upcoming.map((r) => r.id)).toEqual(["tomorrow"]);
    expect(second.inProgress.map((r) => r.id)).toEqual(["today"]);
    expect(second.completed.map((r) => r.id)).toEqual(["yesterday"]);
  });

  it("classifies releases using the ET date near midnight in summer (EDT)", () => {
    const beforeMidnightEt = new Date("2026-07-01T03:30:00.000Z"); // 2026-06-30 23:30 EDT
    const afterMidnightEt = new Date("2026-07-01T04:00:00.000Z"); // 2026-07-01 00:00 EDT
    const releasesList: ReleaseRecord[] = [
      { ...SAMPLE_RELEASE, id: "june30", releaseDate: "2026-06-30" },
      { ...SAMPLE_RELEASE, id: "july1", releaseDate: "2026-07-01" },
    ];

    const first = partitionReleases(releasesList, easternDateOnly(beforeMidnightEt));
    expect(first.upcoming.map((r) => r.id)).toEqual(["july1"]);
    expect(first.inProgress.map((r) => r.id)).toEqual(["june30"]);

    const second = partitionReleases(releasesList, easternDateOnly(afterMidnightEt));
    expect(second.inProgress.map((r) => r.id)).toEqual(["july1"]);
    expect(second.completed.map((r) => r.id)).toEqual(["june30"]);
  });
});

describe("formatReleaseDate", () => {
  it("formats date-only values without shifting the day", () => {
    expect(formatReleaseDate("2027-01-12")).toBe("January 12, 2027");
    expect(formatReleaseDate("2026-12-21")).toBe("December 21, 2026");
    expect(formatReleaseDate("2026-11-27")).toBe("November 27, 2026");
  });

  it("returns an invalid value unchanged", () => {
    expect(formatReleaseDate("not-a-date")).toBe("not-a-date");
  });
});

describe("createRelease", () => {
  it("creates a release when fields are valid", async () => {
    const deps = makeDeps();

    const result = await createRelease(DASHBOARD_ID, VALID_INPUT, deps);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.release.website).toBe(VALID_INPUT.website);
      expect(result.release.releaseDate).toBe(VALID_INPUT.releaseDate);
    }
    expect(deps.insertRelease).toHaveBeenCalledTimes(1);
  });

  it("trims website and description and accepts spaced http URLs", async () => {
    const deps = makeDeps();

    await createRelease(
      DASHBOARD_ID,
      {
        website: "  https://site.example/path  ",
        releaseDate: "2026-01-05",
        description: "  Notes  ",
      },
      deps,
    );

    expect(deps.insertRelease).toHaveBeenCalledWith(
      expect.objectContaining({
        website: "https://site.example/path",
        description: "Notes",
      }),
    );
  });

  it("returns field errors for blank required fields", async () => {
    const deps = makeDeps();

    const result = await createRelease(DASHBOARD_ID, { website: "", releaseDate: "", description: "" }, deps);

    expect(result).toEqual({
      ok: false,
      fieldErrors: {
        website: RELEASE_WEBSITE_REQUIRED_MESSAGE,
        releaseDate: RELEASE_DATE_REQUIRED_MESSAGE,
        description: RELEASE_DESCRIPTION_REQUIRED_MESSAGE,
      },
    });
    expect(deps.insertRelease).not.toHaveBeenCalled();
  });

  it("returns a description error for whitespace-only text", async () => {
    const deps = makeDeps();

    const result = await createRelease(
      DASHBOARD_ID,
      { website: "https://example.com", releaseDate: "2026-12-21", description: "   " },
      deps,
    );

    expect(result).toEqual({
      ok: false,
      fieldErrors: { description: RELEASE_DESCRIPTION_REQUIRED_MESSAGE },
    });
    expect(deps.insertRelease).not.toHaveBeenCalled();
  });

  it("refuses invalid website and date without writing", async () => {
    const deps = makeDeps();

    const result = await createRelease(
      DASHBOARD_ID,
      { website: "not-a-url", releaseDate: "2026-13-40", description: "x" },
      deps,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors.website).toBe(RELEASE_INVALID_WEBSITE_MESSAGE);
      expect(result.fieldErrors.releaseDate).toBe(RELEASE_INVALID_DATE_MESSAGE);
    }
    expect(deps.insertRelease).not.toHaveBeenCalled();
  });

  it("refuses a javascript website URL without writing", async () => {
    const deps = makeDeps();

    const result = await createRelease(
      DASHBOARD_ID,
      { website: "javascript:alert(1)", releaseDate: "2026-12-21", description: "x" },
      deps,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.fieldErrors.website).toBe(RELEASE_INVALID_WEBSITE_MESSAGE);
    expect(deps.insertRelease).not.toHaveBeenCalled();
  });

  it("refuses a nonexistent calendar date", async () => {
    const deps = makeDeps();

    const result = await createRelease(
      DASHBOARD_ID,
      { website: "https://example.com", releaseDate: "2026-02-30", description: "x" },
      deps,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.fieldErrors.releaseDate).toBe(RELEASE_INVALID_DATE_MESSAGE);
    expect(deps.insertRelease).not.toHaveBeenCalled();
  });

  it("refuses when the dashboard does not exist", async () => {
    const deps = makeDeps({ dashboardExists: vi.fn(async () => false) });

    const result = await createRelease(DASHBOARD_ID, VALID_INPUT, deps);

    expect(result).toEqual({ ok: false, fieldErrors: {}, error: DASHBOARD_NOT_FOUND_MESSAGE });
    expect(deps.insertRelease).not.toHaveBeenCalled();
  });

  it("refuses an invalid dashboard id without writing", async () => {
    const deps = makeDeps();

    const result = await createRelease("not-a-uuid", VALID_INPUT, deps);

    expect(result).toEqual({ ok: false, fieldErrors: {}, error: DASHBOARD_NOT_FOUND_MESSAGE });
    expect(deps.dashboardExists).not.toHaveBeenCalled();
    expect(deps.insertRelease).not.toHaveBeenCalled();
  });
});

describe("updateRelease", () => {
  it("updates when the row belongs to the dashboard", async () => {
    const deps = makeDeps();

    const result = await updateRelease(DASHBOARD_ID, { releaseId: RELEASE_ID, ...VALID_INPUT }, deps);

    expect(result.ok).toBe(true);
    expect(deps.updateReleaseRow).toHaveBeenCalledWith(
      expect.objectContaining({ releaseId: RELEASE_ID, dashboardId: DASHBOARD_ID }),
    );
  });

  it("refuses when the release is on another dashboard", async () => {
    const deps = makeDeps({
      getRelease: vi.fn(async () => ({ ...SAMPLE_RELEASE, dashboardId: OTHER_DASHBOARD_ID })),
    });

    const result = await updateRelease(DASHBOARD_ID, { releaseId: RELEASE_ID, ...VALID_INPUT }, deps);

    expect(result).toEqual({ ok: false, fieldErrors: {}, error: RELEASE_NOT_FOUND_MESSAGE });
    expect(deps.updateReleaseRow).not.toHaveBeenCalled();
  });

  it("returns field errors for blank required fields without writing", async () => {
    const deps = makeDeps();

    const result = await updateRelease(
      DASHBOARD_ID,
      { releaseId: RELEASE_ID, website: "", releaseDate: "", description: "" },
      deps,
    );

    expect(result).toEqual({
      ok: false,
      fieldErrors: {
        website: RELEASE_WEBSITE_REQUIRED_MESSAGE,
        releaseDate: RELEASE_DATE_REQUIRED_MESSAGE,
        description: RELEASE_DESCRIPTION_REQUIRED_MESSAGE,
      },
    });
    expect(deps.updateReleaseRow).not.toHaveBeenCalled();
  });

  it("refuses an invalid release id without writing", async () => {
    const deps = makeDeps();

    const result = await updateRelease(DASHBOARD_ID, { releaseId: "not-a-uuid", ...VALID_INPUT }, deps);

    expect(result).toEqual({ ok: false, fieldErrors: {}, error: RELEASE_NOT_FOUND_MESSAGE });
    expect(deps.updateReleaseRow).not.toHaveBeenCalled();
  });
});

describe("deleteRelease", () => {
  it("deletes when the row belongs to the dashboard", async () => {
    const deps = makeDeps();

    const result = await deleteRelease(DASHBOARD_ID, RELEASE_ID, deps);

    expect(result).toEqual({ ok: true });
    expect(deps.deleteReleaseRow).toHaveBeenCalledWith(RELEASE_ID, DASHBOARD_ID);
  });

  it("refuses when the release is missing or on another dashboard", async () => {
    const deps = makeDeps({ getRelease: vi.fn(async () => null) });

    const result = await deleteRelease(DASHBOARD_ID, RELEASE_ID, deps);

    expect(result).toEqual({ ok: false, error: RELEASE_NOT_FOUND_MESSAGE });
    expect(deps.deleteReleaseRow).not.toHaveBeenCalled();
  });

  it("refuses a release from another dashboard without writing", async () => {
    const deps = makeDeps({
      getRelease: vi.fn(async () => ({ ...SAMPLE_RELEASE, dashboardId: OTHER_DASHBOARD_ID })),
    });

    const result = await deleteRelease(DASHBOARD_ID, RELEASE_ID, deps);

    expect(result).toEqual({ ok: false, error: RELEASE_NOT_FOUND_MESSAGE });
    expect(deps.deleteReleaseRow).not.toHaveBeenCalled();
  });

  it("refuses an invalid release id without writing", async () => {
    const deps = makeDeps();

    const result = await deleteRelease(DASHBOARD_ID, "not-a-uuid", deps);

    expect(result).toEqual({ ok: false, error: RELEASE_NOT_FOUND_MESSAGE });
    expect(deps.deleteReleaseRow).not.toHaveBeenCalled();
  });
});
