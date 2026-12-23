/** Money is always integer paise. Never do arithmetic on rupee floats. */
const whole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });

export function formatMoney(paise: number): string {
  return (paise % 100 === 0 ? whole : exact).format(paise / 100);
}

/** "1,500.50" -> 150050. Returns null if it is not a valid amount. */
export function parseRupees(input: string): number | null {
  const clean = input.replace(/[₹,\s]/g, "");
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(clean)) return null;
  const [rupees, fraction = ""] = clean.split(".");
  return Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
}

export function toRupeeInput(paise: number): string {
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

/** Prices include GST, so this is the tax already inside the total. */
export function gstInside(totalPaise: number, rateBp: number): number {
  return totalPaise - Math.round((totalPaise * 10_000) / (10_000 + rateBp));
}

/** CGST and SGST halves that always add up to the exact tax. */
export function splitGst(gstPaise: number): { cgst: number; sgst: number } {
  const cgst = Math.floor(gstPaise / 2);
  return { cgst, sgst: gstPaise - cgst };
}
