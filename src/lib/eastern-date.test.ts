import { describe, expect, it } from "vitest";
import { easternDateOnly } from "./eastern-date";

describe("easternDateOnly", () => {
  it("formats winter and summer dates in Eastern Time", () => {
    // 2026-01-15T04:30Z is 2026-01-14 23:30 EST.
    expect(easternDateOnly(new Date("2026-01-15T04:30:00.000Z"))).toBe("2026-01-14");
    expect(easternDateOnly(new Date("2026-01-15T05:00:00.000Z"))).toBe("2026-01-15");
    // 2026-07-01T03:59Z is 2026-06-30 23:59 EDT.
    expect(easternDateOnly(new Date("2026-07-01T03:59:00.000Z"))).toBe("2026-06-30");
    expect(easternDateOnly(new Date("2026-07-01T04:00:00.000Z"))).toBe("2026-07-01");
  });

  it("handles the DST change days", () => {
    // Clocks spring forward on Sunday 2026-03-08 at 02:00 local time (07:00Z).
    expect(easternDateOnly(new Date("2026-03-08T06:59:00.000Z"))).toBe("2026-03-08");
    expect(easternDateOnly(new Date("2026-03-08T07:00:00.000Z"))).toBe("2026-03-08");
    expect(easternDateOnly(new Date("2026-03-09T03:59:00.000Z"))).toBe("2026-03-08");
    expect(easternDateOnly(new Date("2026-03-09T04:00:00.000Z"))).toBe("2026-03-09");
    // Clocks fall back on Sunday 2026-11-01 at 02:00 local time (06:00Z).
    expect(easternDateOnly(new Date("2026-11-01T05:30:00.000Z"))).toBe("2026-11-01");
    expect(easternDateOnly(new Date("2026-11-01T06:30:00.000Z"))).toBe("2026-11-01");
    expect(easternDateOnly(new Date("2026-11-02T04:59:00.000Z"))).toBe("2026-11-01");
    expect(easternDateOnly(new Date("2026-11-02T05:00:00.000Z"))).toBe("2026-11-02");
  });

  it("stays on Sunday evening Eastern Time after UTC has crossed into Monday", () => {
    expect(easternDateOnly(new Date("2026-12-21T04:30:00.000Z"))).toBe("2026-12-20");
    expect(easternDateOnly(new Date("2026-12-21T04:59:59.999Z"))).toBe("2026-12-20");
    expect(easternDateOnly(new Date("2026-12-21T05:00:00.000Z"))).toBe("2026-12-21");
  });
});
