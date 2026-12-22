import { describe, expect, it } from "vitest";
import {
  addWeeks,
  formatDateOnly,
  isoWeekNumber,
  isWeekStart,
  mondayOf,
  monthLabel,
  monthOfWeek,
  parseDateOnly,
  quarterLabel,
  quarterOfWeek,
  resolveWeekParam,
  weekLabel,
} from "./weeks";

describe("mondayOf", () => {
  it("returns the Monday of the week for every weekday", () => {
    // 2026-12-14 is a Monday, 2026-12-20 is the Sunday of that week.
    for (let day = 14; day <= 20; day += 1) {
      expect(mondayOf(`2026-12-${day}`)).toBe("2026-12-14");
    }
    expect(mondayOf("2026-12-21")).toBe("2026-12-21");
  });

  it("crosses month, year and leap-day boundaries", () => {
    // Thursday 2026-12-31 and Sunday 2027-01-03 belong to the week of Monday 2026-12-28.
    expect(mondayOf("2026-12-31")).toBe("2026-12-28");
    expect(mondayOf("2027-01-01")).toBe("2026-12-28");
    expect(mondayOf("2027-01-03")).toBe("2026-12-28");
    expect(mondayOf("2027-01-04")).toBe("2027-01-04");
    // Thursday 2024-02-29 in a leap year.
    expect(mondayOf("2024-02-29")).toBe("2024-02-26");
    expect(mondayOf("2024-03-01")).toBe("2024-02-26");
    expect(mondayOf("2024-03-04")).toBe("2024-03-04");
  });
});

describe("formatDateOnly and parseDateOnly", () => {
  it("formats UTC dates and parses strict YYYY-MM-DD values", () => {
    expect(formatDateOnly(new Date("2026-12-21T23:59:59.999Z"))).toBe("2026-12-21");
    expect(formatDateOnly(new Date("2026-12-21T00:00:00.000Z"))).toBe("2026-12-21");

    expect(parseDateOnly("2026-12-21")?.toISOString()).toBe("2026-12-21T00:00:00.000Z");
    expect(parseDateOnly("2026-12-21T00:00:00.000Z")).toBeNull();
    expect(parseDateOnly("2026-2-16")).toBeNull();
    expect(parseDateOnly("2026-02-29")).toBeNull();
    expect(parseDateOnly("2026-13-01")).toBeNull();
    expect(parseDateOnly("not-a-date")).toBeNull();
  });
});

describe("isWeekStart", () => {
  it("accepts only real YYYY-MM-DD Mondays", () => {
    expect(isWeekStart("2026-12-14")).toBe(true);
    expect(isWeekStart("2026-12-21")).toBe(true);
    expect(isWeekStart("2027-01-04")).toBe(true);
    expect(isWeekStart("2024-02-26")).toBe(true);

    expect(isWeekStart("2026-12-15")).toBe(false);
    expect(isWeekStart("2026-12-20")).toBe(false);
    expect(isWeekStart("2026-12-14T00:00:00.000Z")).toBe(false);
    expect(isWeekStart("2026-2-16")).toBe(false);
    expect(isWeekStart("2026-02-30")).toBe(false);
    expect(isWeekStart("")).toBe(false);
    expect(isWeekStart("not-a-date")).toBe(false);
  });
});

describe("addWeeks", () => {
  it("moves exactly seven days per week across month, year, quarter and leap boundaries", () => {
    expect(addWeeks("2026-12-14", 1)).toBe("2026-12-21");
    expect(addWeeks("2026-12-14", -1)).toBe("2026-12-07");
    expect(addWeeks("2026-12-14", 0)).toBe("2026-12-14");
    expect(addWeeks("2026-11-30", 1)).toBe("2026-12-07");
    expect(addWeeks("2026-12-28", 1)).toBe("2027-01-04");
    expect(addWeeks("2027-01-04", -1)).toBe("2026-12-28");
    expect(addWeeks("2026-03-30", 1)).toBe("2026-04-06");
    expect(addWeeks("2024-02-26", 1)).toBe("2024-03-04");
    // Weeks crossing DST changes stay seven UTC days.
    expect(addWeeks("2026-03-23", 1)).toBe("2026-03-30");
    expect(addWeeks("2026-10-26", 1)).toBe("2026-11-02");
  });

  it("throws on malformed dates", () => {
    expect(() => addWeeks("not-a-date", 1)).toThrow(RangeError);
  });
});

describe("isoWeekNumber", () => {
  it("handles year boundaries, week 53 and week 1", () => {
    expect(isoWeekNumber("2026-12-14")).toBe(51);
    expect(isoWeekNumber("2026-12-21")).toBe(52);
    expect(isoWeekNumber("2026-12-28")).toBe(53);
    expect(isoWeekNumber("2027-01-04")).toBe(1);
    expect(isoWeekNumber("2020-12-28")).toBe(53);
    expect(isoWeekNumber("2021-01-04")).toBe(1);
    expect(isoWeekNumber("2015-12-28")).toBe(53);
    expect(isoWeekNumber("2016-01-04")).toBe(1);
    expect(isoWeekNumber("2024-12-30")).toBe(1);
    expect(isoWeekNumber("2025-01-06")).toBe(2);
  });
});

describe("weekLabel", () => {
  it("formats same-month, month-crossing and year-crossing weeks", () => {
    expect(weekLabel("2026-12-14")).toBe("14–20 Dec 2026 · ISO week 51");
    expect(weekLabel("2026-12-21")).toBe("21–27 Dec 2026 · ISO week 52");
    expect(weekLabel("2026-12-28")).toBe("28 Dec 2026 – 3 Jan 2027 · ISO week 53");
    expect(weekLabel("2026-11-30")).toBe("30 Nov – 6 Dec 2026 · ISO week 49");
    expect(weekLabel("2026-08-31")).toBe("31 Aug – 6 Sep 2026 · ISO week 36");
  });
});

describe("monthOfWeek and monthLabel", () => {
  it("derives the first of the month from the week's Monday, not from Sunday", () => {
    expect(monthOfWeek("2026-12-21")).toBe("2026-12-01");
    expect(monthOfWeek("2026-12-28")).toBe("2026-12-01");
    // Week of Mon 30 Nov 2026 – Sun 6 Dec 2026 belongs to November because Monday is 30 Nov.
    expect(monthOfWeek("2026-11-30")).toBe("2026-11-01");
    // Week of Mon 28 Dec 2026 – Sun 3 Jan 2027 belongs to December 2026.
    expect(monthOfWeek("2026-12-28")).toBe("2026-12-01");
    expect(monthOfWeek("2027-01-04")).toBe("2027-01-01");
    expect(monthOfWeek("2026-08-31")).toBe("2026-08-01");
    expect(monthOfWeek("2024-02-26")).toBe("2024-02-01");
  });

  it("rejects malformed dates", () => {
    expect(() => monthOfWeek("not-a-date")).toThrow(RangeError);
    expect(() => monthOfWeek("2026-02-30")).toThrow(RangeError);
    expect(() => monthLabel("2026-02-30")).toThrow(RangeError);
  });

  it("formats month starts as full month and year", () => {
    expect(monthLabel("2026-12-01")).toBe("December 2026");
    expect(monthLabel("2026-11-01")).toBe("November 2026");
    expect(monthLabel("2027-01-01")).toBe("January 2027");
    expect(() => monthLabel("2026-12-21")).toThrow(RangeError);
  });
});

describe("quarterOfWeek and quarterLabel", () => {
  it("labels quarters and keeps late-December Mondays in Q4", () => {
    expect(quarterOfWeek("2026-12-28")).toBe("2026-10-01");
    expect(quarterOfWeek("2026-03-30")).toBe("2026-01-01");
    expect(quarterOfWeek("2026-04-06")).toBe("2026-04-01");
    expect(quarterOfWeek("2026-06-29")).toBe("2026-04-01");
    expect(quarterOfWeek("2027-01-04")).toBe("2027-01-01");
    expect(quarterLabel("2026-10-01")).toBe("Q4 2026");
    expect(quarterLabel("2026-01-01")).toBe("Q1 2026");
    expect(() => quarterLabel("2026-12-21")).toThrow(RangeError);
  });
});

describe("resolveWeekParam", () => {
  const NOW = new Date("2026-12-24T15:00:00.000Z"); // Thursday

  it("keeps a valid Monday, including past and future weeks", () => {
    expect(resolveWeekParam("2026-12-14", NOW)).toBe("2026-12-14");
    expect(resolveWeekParam("2025-01-06", NOW)).toBe("2025-01-06");
    expect(resolveWeekParam("2027-03-01", NOW)).toBe("2027-03-01");
  });

  it("falls back to the current Eastern Time week for missing or invalid values", () => {
    expect(resolveWeekParam(undefined, NOW)).toBe("2026-12-21");
    expect(resolveWeekParam("", NOW)).toBe("2026-12-21");
    expect(resolveWeekParam("not-a-date", NOW)).toBe("2026-12-21");
    expect(resolveWeekParam("2026-02-30", NOW)).toBe("2026-12-21");
    // A mid-week date is invalid, not normalised to its own week.
    expect(resolveWeekParam("2026-12-16", NOW)).toBe("2026-12-21");
    expect(resolveWeekParam("2026-12-15", NOW)).toBe("2026-12-21");
    expect(resolveWeekParam(["2026-12-14"], NOW)).toBe("2026-12-21");
    expect(resolveWeekParam(["2026-12-14", "2026-12-21"], NOW)).toBe("2026-12-21");
  });

  it("defaults the current week on Eastern Time Sunday/Monday boundaries", () => {
    // Sunday 2026-12-20 23:59 ET is Monday 2026-12-21 04:59 UTC: still the week of 14 Dec.
    expect(resolveWeekParam(undefined, new Date("2026-12-21T04:59:59.999Z"))).toBe("2026-12-14");
    // Monday 2026-12-21 00:00 ET is 05:00 UTC: the new week.
    expect(resolveWeekParam(undefined, new Date("2026-12-21T05:00:00.000Z"))).toBe("2026-12-21");
  });
});
