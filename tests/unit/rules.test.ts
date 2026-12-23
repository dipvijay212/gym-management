import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { guessMapping, parseImportDate } from "@/features/import/fields";
import { parseCsv, readTable } from "@/features/import/parse";
import { settingsSchema } from "@/features/settings/service";
import { gymAccess } from "@/lib/access";
import { sniffImage } from "@/lib/image-type";
import { formatMoney, gstInside, parseRupees, splitGst } from "@/lib/money";
import { can } from "@/lib/permissions";
import { mobile, normalizePhone, optionalDate, optionalMobile, optionalRupees } from "@/lib/validation";

describe("money", () => {
  it("uses Indian number formatting", () => {
    expect(formatMoney(12_345_600)).toBe("₹1,23,456");
    expect(formatMoney(150_050)).toBe("₹1,500.50");
  });
  it("reads rupees without float errors", () => {
    expect(parseRupees("1,500.50")).toBe(150_050);
    expect(parseRupees("0.29")).toBe(29);
    expect(parseRupees("₹ 1000")).toBe(100_000);
    for (const bad of ["", "-5", "1.234", "abc", "1e5"]) expect(parseRupees(bad)).toBeNull();
  });
  it("finds the GST inside a price, and the halves always add up", () => {
    expect(gstInside(105_000, 500)).toBe(5_000);
    expect(gstInside(118_000, 1800)).toBe(18_000);
    expect(gstInside(100_000, 0)).toBe(0);
    for (const total of [1, 99, 100_001, 123_457]) {
      const gst = gstInside(total, 500);
      const { cgst, sgst } = splitGst(gst);
      expect(cgst + sgst).toBe(gst);
    }
  });
});

describe("subscription access", () => {
  const paid = { kind: "paid" as const, endsOn: "2026-05-10" };
  it.each([
    ["2026-05-10", "active", true], ["2026-05-11", "grace", true], ["2026-05-17", "grace", true], ["2026-05-18", "readonly", false],
  ])("on %s it is %s", (day, state, canWrite) => expect(gymAccess(paid, false, day)).toMatchObject({ state, canWrite }));
  it("handles trial, suspension and no subscription", () => {
    expect(gymAccess({ kind: "trial", endsOn: "2026-05-10" }, false, "2026-05-01")).toMatchObject({ state: "trial", daysLeft: 9 });
    expect(gymAccess(paid, true, "2026-05-01")).toMatchObject({ state: "suspended", canWrite: false });
    expect(gymAccess(null, false, "2026-05-01")).toMatchObject({ state: "readonly", canWrite: false });
  });
});

describe("permissions", () => {
  it("staff can run the desk but not owner tasks", () => {
    for (const p of ["members.edit", "payments.collect", "attendance.checkin", "renewals.view"] as const) expect(can("staff", p)).toBe(true);
    for (const p of ["members.archive", "payments.reverse", "memberships.cancel", "collection.view", "plans.manage", "settings.manage", "staff.manage", "audit.view"] as const) {
      expect(can("staff", p)).toBe(false);
      expect(can("owner", p)).toBe(true);
    }
  });
  it("trainers have no access in Phase 1", () => expect(can("trainer", "members.view")).toBe(false));
});

describe("validation", () => {
  it("normalises Indian mobile numbers", () => {
    for (const v of ["+91 98765 43210", "098765-43210", "9876543210"]) expect(normalizePhone(v)).toBe("9876543210");
    expect(mobile.safeParse("12345").success).toBe(false);
    expect(mobile.safeParse("").error?.issues[0].message).toBe("required");
  });
  it("treats blank optional fields as empty", () => {
    expect(optionalMobile.parse("")).toBeNull();
    expect(optionalDate.parse(undefined)).toBeNull();
    expect(optionalRupees.parse("")).toBe(0);
  });
  it("needs a GSTIN before GST can be switched on, and reads unticked boxes as off", () => {
    const base = { name: "G", address: "a", city: "c", state: "s", pincode: "411001", phone: "9876543210", gstRatePercent: "5", memberCodePrefix: "gy", duplicateCheckinMinutes: "60" };
    expect(settingsSchema.safeParse({ ...base, gstEnabled: "on", gstin: "" }).success).toBe(false);
    expect(settingsSchema.parse({ ...base, gstin: "27aapfu0939f1zv" })).toMatchObject({ gstEnabled: false, staffCanOverride: false, gstin: "27AAPFU0939F1ZV", memberCodePrefix: "GY" });
  });
  it("checks image bytes, not file names", () => {
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, ...Array(9).fill(0)]))).toBe("jpeg");
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
  });
});

describe("import parsing", () => {
  it("reads a real Excel file with dates and numbers", async () => {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("Members");
    sheet.addRow(["Name", "Mobile", "Expiry"]);
    sheet.addRow(["Ravi", 9876543210, new Date(Date.UTC(2026, 11, 31))]);
    const file = new File([new Uint8Array(await book.xlsx.writeBuffer())], "m.xlsx");
    expect(await readTable(file)).toEqual({ headers: ["Name", "Mobile", "Expiry"], rows: [["Ravi", "9876543210", "2026-12-31"]] });
  });
  it("refuses other files", async () => {
    await expect(readTable(new File([new Uint8Array([1, 0, 2, 0])], "x.csv"))).rejects.toThrow("fileType");
    await expect(readTable(new File(["Name\n"], "x.csv"))).rejects.toThrow("fileEmpty");
  });
  it("reads quoted CSV", () => expect(parseCsv('\uFEFFName,Note\r\n"Rao, A","said ""hi""\nbye"\n')).toEqual([["Name", "Note"], ["Rao, A", 'said "hi"\nbye']]));
  it.each([["31/01/2026", "2026-01-31"], ["1-2-26", "2026-02-01"], ["5 Mar 2026", "2026-03-05"], ["2026-03-05", "2026-03-05"], ["15/08/92", "1992-08-15"], ["soon", null]])("date %s -> %s", (a, b) => expect(parseImportDate(a)).toBe(b));
  it("guesses columns", () => expect(guessMapping(["Member Name", "Mobile No", "Expiry Date", "Package", "Due"])).toEqual({ name: 0, phone: 1, endDate: 2, planName: 3, duePaise: 4 }));
});
