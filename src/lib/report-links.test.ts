import { describe, expect, it, vi } from "vitest";
import { DASHBOARD_NOT_FOUND_MESSAGE } from "@/lib/dashboard-messages";
import {
  createReportLink,
  deleteReportLink,
  formatReportDate,
  listReportLinksForDashboard,
  REPORT_LINK_INVALID_DATE_MESSAGE,
  REPORT_LINK_NOT_FOUND_MESSAGE,
  REPORT_LINK_REPORT_DATE_REQUIRED_MESSAGE,
  REPORT_LINK_TITLE_REQUIRED_MESSAGE,
  REPORT_LINK_URL_REQUIRED_MESSAGE,
  type ReportLinkRecord,
  type ReportLinksDeps,
  sortReportLinksNewestFirst,
  updateReportLink,
} from "./report-links";

const DASHBOARD_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_DASHBOARD_ID = "22222222-2222-4222-8222-222222222222";
const LINK_ID = "33333333-3333-4333-8333-333333333333";

const SAMPLE_LINK: ReportLinkRecord = {
  id: LINK_ID,
  dashboardId: DASHBOARD_ID,
  title: "Q4 report",
  url: "https://example.com/report",
  reportDate: "2026-11-30",
  createdAt: "2026-12-01T10:00:00.000Z",
};

function makeDeps(overrides: Partial<ReportLinksDeps> = {}): ReportLinksDeps {
  return {
    dashboardExists: vi.fn(async () => true),
    listReportLinks: vi.fn(async () => []),
    getReportLink: vi.fn(async () => SAMPLE_LINK),
    insertReportLink: vi.fn(async (input) => ({
      id: LINK_ID,
      dashboardId: input.dashboardId,
      title: input.title,
      url: input.url,
      reportDate: input.reportDate,
      createdAt: "2026-12-01T10:00:00.000Z",
    })),
    updateReportLinkRow: vi.fn(async () => true),
    deleteReportLinkRow: vi.fn(async () => true),
    ...overrides,
  };
}

const VALID_INPUT = {
  title: "Monthly summary",
  url: "https://example.com/docs/summary",
  reportDate: "2026-11-30",
};

describe("formatReportDate", () => {
  it("formats date-only values without shifting the day", () => {
    expect(formatReportDate("2026-11-30")).toBe("November 30, 2026");
    expect(formatReportDate("2026-10-05")).toBe("October 5, 2026");
    expect(formatReportDate("2027-01-12")).toBe("January 12, 2027");
  });

  it("returns an invalid value unchanged", () => {
    expect(formatReportDate("not-a-date")).toBe("not-a-date");
  });
});

describe("sortReportLinksNewestFirst", () => {
  it("orders by report date descending, then creation time descending", () => {
    const links: ReportLinkRecord[] = [
      { ...SAMPLE_LINK, id: "old-date", reportDate: "2026-10-05", createdAt: "2026-12-03T10:00:00.000Z" },
      {
        ...SAMPLE_LINK,
        id: "new-date-older",
        reportDate: "2026-11-30",
        createdAt: "2026-11-30T10:00:00.000Z",
      },
      {
        ...SAMPLE_LINK,
        id: "new-date-newer",
        reportDate: "2026-11-30",
        createdAt: "2026-12-01T10:00:00.000Z",
      },
      { ...SAMPLE_LINK, id: "middle-date", reportDate: "2026-11-16", createdAt: "2026-11-16T10:00:00.000Z" },
    ];

    expect(sortReportLinksNewestFirst(links).map((link) => link.id)).toEqual([
      "new-date-newer",
      "new-date-older",
      "middle-date",
      "old-date",
    ]);
  });

  it("breaks same-date and same-creation-time ties deterministically by id", () => {
    const links: ReportLinkRecord[] = [
      { ...SAMPLE_LINK, id: "a", reportDate: "2026-11-30", createdAt: "2026-12-01T10:00:00.000Z" },
      { ...SAMPLE_LINK, id: "c", reportDate: "2026-11-30", createdAt: "2026-12-01T10:00:00.000Z" },
      { ...SAMPLE_LINK, id: "b", reportDate: "2026-11-30", createdAt: "2026-12-01T10:00:00.000Z" },
    ];

    expect(sortReportLinksNewestFirst(links).map((link) => link.id)).toEqual(["c", "b", "a"]);
  });

  it("does not mutate the input array", () => {
    const links: ReportLinkRecord[] = [
      { ...SAMPLE_LINK, id: "older", reportDate: "2026-11-16" },
      { ...SAMPLE_LINK, id: "newer", reportDate: "2026-11-30" },
    ];

    sortReportLinksNewestFirst(links);

    expect(links.map((link) => link.id)).toEqual(["older", "newer"]);
  });
});

describe("listReportLinksForDashboard", () => {
  it("returns empty for invalid dashboard id without calling deps", async () => {
    const deps = makeDeps();

    const result = await listReportLinksForDashboard("not-a-uuid", deps);

    expect(result).toEqual([]);
    expect(deps.listReportLinks).not.toHaveBeenCalled();
  });

  it("delegates to deps for valid dashboard id and sorts newest first", async () => {
    const unordered: ReportLinkRecord[] = [
      { ...SAMPLE_LINK, id: "older", reportDate: "2026-11-16" },
      { ...SAMPLE_LINK, id: "newer", reportDate: "2026-11-30" },
    ];
    const deps = makeDeps({ listReportLinks: vi.fn(async () => unordered) });

    const result = await listReportLinksForDashboard(DASHBOARD_ID, deps);

    expect(deps.listReportLinks).toHaveBeenCalledWith(DASHBOARD_ID);
    expect(result.map((link) => link.id)).toEqual(["newer", "older"]);
  });
});

describe("createReportLink", () => {
  it("creates a link when fields are valid", async () => {
    const deps = makeDeps();

    const result = await createReportLink(DASHBOARD_ID, VALID_INPUT, deps);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.link.title).toBe(VALID_INPUT.title);
      expect(result.link.url).toBe(VALID_INPUT.url);
      expect(result.link.reportDate).toBe(VALID_INPUT.reportDate);
    }
    expect(deps.insertReportLink).toHaveBeenCalledTimes(1);
  });

  it("trims title and url and accepts spaced links", async () => {
    const deps = makeDeps();

    await createReportLink(
      DASHBOARD_ID,
      {
        title: "  Report title  ",
        url: "  https://site.example/path  ",
        reportDate: "2026-11-30",
      },
      deps,
    );

    expect(deps.insertReportLink).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Report title",
        url: "https://site.example/path",
        reportDate: "2026-11-30",
      }),
    );
  });

  it("accepts both http and https links and does not otherwise validate the link", async () => {
    const urls = ["http://example.com/report", "https://example.com/report", "not-a-url", "docs/report.pdf"];

    for (const url of urls) {
      const deps = makeDeps();
      const result = await createReportLink(
        DASHBOARD_ID,
        { title: "Doc", url, reportDate: "2026-11-30" },
        deps,
      );

      expect(result.ok).toBe(true);
      expect(deps.insertReportLink).toHaveBeenCalledWith(expect.objectContaining({ url }));
    }
  });

  it("returns field errors for blank required fields", async () => {
    const deps = makeDeps();

    const result = await createReportLink(DASHBOARD_ID, { title: "", url: "", reportDate: "" }, deps);

    expect(result).toEqual({
      ok: false,
      fieldErrors: {
        title: REPORT_LINK_TITLE_REQUIRED_MESSAGE,
        url: REPORT_LINK_URL_REQUIRED_MESSAGE,
        reportDate: REPORT_LINK_REPORT_DATE_REQUIRED_MESSAGE,
      },
    });
    expect(deps.insertReportLink).not.toHaveBeenCalled();
  });

  it("returns required errors for whitespace-only values", async () => {
    const deps = makeDeps();

    const result = await createReportLink(
      DASHBOARD_ID,
      { title: "   ", url: "   ", reportDate: "   " },
      deps,
    );

    expect(result).toEqual({
      ok: false,
      fieldErrors: {
        title: REPORT_LINK_TITLE_REQUIRED_MESSAGE,
        url: REPORT_LINK_URL_REQUIRED_MESSAGE,
        reportDate: REPORT_LINK_REPORT_DATE_REQUIRED_MESSAGE,
      },
    });
    expect(deps.insertReportLink).not.toHaveBeenCalled();
  });

  it("refuses malformed and nonexistent calendar dates without writing", async () => {
    const deps = makeDeps();

    for (const reportDate of ["2026-13-40", "2026-02-30", "not-a-date"]) {
      const result = await createReportLink(
        DASHBOARD_ID,
        { title: "Doc", url: "https://example.com", reportDate },
        deps,
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.fieldErrors.reportDate).toBe(REPORT_LINK_INVALID_DATE_MESSAGE);
      }
    }
    expect(deps.insertReportLink).not.toHaveBeenCalled();
  });

  it("refuses when the dashboard does not exist", async () => {
    const deps = makeDeps({ dashboardExists: vi.fn(async () => false) });

    const result = await createReportLink(DASHBOARD_ID, VALID_INPUT, deps);

    expect(result).toEqual({ ok: false, fieldErrors: {}, error: DASHBOARD_NOT_FOUND_MESSAGE });
    expect(deps.insertReportLink).not.toHaveBeenCalled();
  });

  it("refuses an invalid dashboard id without writing", async () => {
    const deps = makeDeps();

    const result = await createReportLink("not-a-uuid", VALID_INPUT, deps);

    expect(result).toEqual({ ok: false, fieldErrors: {}, error: DASHBOARD_NOT_FOUND_MESSAGE });
    expect(deps.dashboardExists).not.toHaveBeenCalled();
    expect(deps.insertReportLink).not.toHaveBeenCalled();
  });
});

describe("updateReportLink", () => {
  it("updates when the row belongs to the dashboard", async () => {
    const deps = makeDeps();

    const result = await updateReportLink(
      DASHBOARD_ID,
      { linkId: LINK_ID, ...VALID_INPUT, reportDate: "2026-12-15" },
      deps,
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.link.reportDate).toBe("2026-12-15");
      expect(result.link.createdAt).toBe(SAMPLE_LINK.createdAt);
    }
    expect(deps.updateReportLinkRow).toHaveBeenCalledWith(
      expect.objectContaining({
        linkId: LINK_ID,
        dashboardId: DASHBOARD_ID,
        reportDate: "2026-12-15",
      }),
    );
  });

  it("refuses when the link is on another dashboard", async () => {
    const deps = makeDeps({
      getReportLink: vi.fn(async () => ({ ...SAMPLE_LINK, dashboardId: OTHER_DASHBOARD_ID })),
    });

    const result = await updateReportLink(DASHBOARD_ID, { linkId: LINK_ID, ...VALID_INPUT }, deps);

    expect(result).toEqual({ ok: false, fieldErrors: {}, error: REPORT_LINK_NOT_FOUND_MESSAGE });
    expect(deps.updateReportLinkRow).not.toHaveBeenCalled();
  });

  it("returns field errors for blank required fields without writing", async () => {
    const deps = makeDeps();

    const result = await updateReportLink(
      DASHBOARD_ID,
      { linkId: LINK_ID, title: "", url: "", reportDate: "" },
      deps,
    );

    expect(result).toEqual({
      ok: false,
      fieldErrors: {
        title: REPORT_LINK_TITLE_REQUIRED_MESSAGE,
        url: REPORT_LINK_URL_REQUIRED_MESSAGE,
        reportDate: REPORT_LINK_REPORT_DATE_REQUIRED_MESSAGE,
      },
    });
    expect(deps.updateReportLinkRow).not.toHaveBeenCalled();
  });

  it("refuses an invalid report date without writing", async () => {
    const deps = makeDeps();

    const result = await updateReportLink(
      DASHBOARD_ID,
      { linkId: LINK_ID, title: "Doc", url: "https://example.com", reportDate: "2026-02-30" },
      deps,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors.reportDate).toBe(REPORT_LINK_INVALID_DATE_MESSAGE);
    }
    expect(deps.updateReportLinkRow).not.toHaveBeenCalled();
  });

  it("accepts http and unvalidated links for updates", async () => {
    const deps = makeDeps();

    const result = await updateReportLink(
      DASHBOARD_ID,
      { linkId: LINK_ID, title: "Doc", url: "http://example.com/report", reportDate: "2026-11-30" },
      deps,
    );

    expect(result.ok).toBe(true);
    expect(deps.updateReportLinkRow).toHaveBeenCalledWith(
      expect.objectContaining({ url: "http://example.com/report" }),
    );
  });

  it("refuses an invalid link id without writing", async () => {
    const deps = makeDeps();

    const result = await updateReportLink(DASHBOARD_ID, { linkId: "not-a-uuid", ...VALID_INPUT }, deps);

    expect(result).toEqual({ ok: false, fieldErrors: {}, error: REPORT_LINK_NOT_FOUND_MESSAGE });
    expect(deps.updateReportLinkRow).not.toHaveBeenCalled();
  });
});

describe("deleteReportLink", () => {
  it("deletes when the row belongs to the dashboard", async () => {
    const deps = makeDeps();

    const result = await deleteReportLink(DASHBOARD_ID, LINK_ID, deps);

    expect(result).toEqual({ ok: true });
    expect(deps.deleteReportLinkRow).toHaveBeenCalledWith(LINK_ID, DASHBOARD_ID);
  });

  it("refuses when the link is missing or on another dashboard", async () => {
    const deps = makeDeps({ getReportLink: vi.fn(async () => null) });

    const result = await deleteReportLink(DASHBOARD_ID, LINK_ID, deps);

    expect(result).toEqual({ ok: false, error: REPORT_LINK_NOT_FOUND_MESSAGE });
    expect(deps.deleteReportLinkRow).not.toHaveBeenCalled();
  });

  it("refuses a link from another dashboard without writing", async () => {
    const deps = makeDeps({
      getReportLink: vi.fn(async () => ({ ...SAMPLE_LINK, dashboardId: OTHER_DASHBOARD_ID })),
    });

    const result = await deleteReportLink(DASHBOARD_ID, LINK_ID, deps);

    expect(result).toEqual({ ok: false, error: REPORT_LINK_NOT_FOUND_MESSAGE });
    expect(deps.deleteReportLinkRow).not.toHaveBeenCalled();
  });

  it("refuses an invalid link id without writing", async () => {
    const deps = makeDeps();

    const result = await deleteReportLink(DASHBOARD_ID, "not-a-uuid", deps);

    expect(result).toEqual({ ok: false, error: REPORT_LINK_NOT_FOUND_MESSAGE });
    expect(deps.deleteReportLinkRow).not.toHaveBeenCalled();
  });

  it("refuses an invalid dashboard id without writing", async () => {
    const deps = makeDeps();

    const result = await deleteReportLink("not-a-uuid", LINK_ID, deps);

    expect(result).toEqual({ ok: false, error: REPORT_LINK_NOT_FOUND_MESSAGE });
    expect(deps.deleteReportLinkRow).not.toHaveBeenCalled();
  });
});
