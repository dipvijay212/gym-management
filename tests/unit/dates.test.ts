import { describe, expect, it } from "vitest";
import { addDays, financialYear, isValidDate, membershipEndDate, monthRange, renewalStartDate, todayIst } from "@/lib/dates";

describe("membershipEndDate (inclusive)", () => {
  it.each([
    ["2026-01-10", 1, "month", "2026-02-09"],
    ["2026-01-01", 1, "month", "2026-01-31"],
    ["2026-01-28", 1, "month", "2026-02-27"],
    ["2026-01-29", 1, "month", "2026-02-28"],
    ["2026-01-30", 1, "month", "2026-02-28"],
    ["2026-01-31", 1, "month", "2026-02-28"],
    ["2028-01-31", 1, "month", "2028-02-29"],
    ["2026-01-31", 3, "month", "2026-04-30"],
    ["2026-03-31", 1, "month", "2026-04-30"],
    ["2026-12-15", 1, "month", "2027-01-14"],
    ["2026-01-31", 12, "month", "2027-01-30"],
    ["2028-02-29", 12, "month", "2029-02-28"],
    ["2026-01-10", 1, "day", "2026-01-10"],
    ["2026-01-10", 30, "day", "2026-02-08"],
  ] as const)("%s + %i %s ends %s", (start, n, unit, end) => expect(membershipEndDate(start, n, unit)).toBe(end));

  it("back-to-back renewals leave no gap and no overlap, from every start day", () => {
    for (let i = 0; i < 366; i++) {
      const start = addDays("2028-01-01", i);
      const end = membershipEndDate(start, 1, "month");
      expect(renewalStartDate(end, start)).toBe(addDays(end, 1));
      expect(end > start).toBe(true);
    }
  });
});

describe("renewalStartDate", () => {
  it("early: the day after the current end", () => expect(renewalStartDate("2026-02-09", "2026-02-01")).toBe("2026-02-10"));
  it("on the last day: tomorrow", () => expect(renewalStartDate("2026-02-09", "2026-02-09")).toBe("2026-02-10"));
  it("late: today", () => expect(renewalStartDate("2026-02-09", "2026-02-20")).toBe("2026-02-20"));
  it("first time: today", () => expect(renewalStartDate(null, "2026-02-20")).toBe("2026-02-20"));
});

describe("India time", () => {
  it("the day changes at 18:30 UTC", () => {
    expect(todayIst(new Date("2026-03-31T18:29:59Z"))).toBe("2026-03-31");
    expect(todayIst(new Date("2026-03-31T18:30:00Z"))).toBe("2026-04-01");
  });
  it("the financial year starts on 1 April", () => {
    expect(financialYear("2026-03-31")).toBe("2025-26");
    expect(financialYear("2026-04-01")).toBe("2026-27");
    expect(financialYear("2099-12-01")).toBe("2099-00");
  });
  it("month ranges cross years", () => {
    expect(monthRange("2026-02-10")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthRange("2026-02-10", -5)).toEqual({ from: "2025-09-01", to: "2025-09-30" });
  });
  it("rejects impossible dates", () => {
    expect(isValidDate("2026-02-29")).toBe(false);
    expect(isValidDate("2028-02-29")).toBe(true);
    expect(isValidDate("29/02/2028")).toBe(false);
  });
});
