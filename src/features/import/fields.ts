export const IMPORT_FIELDS = [
  "name", "phone", "email", "gender", "dateOfBirth", "address", "emergencyName", "emergencyPhone", "joinedOn", "notes",
  "planName", "startDate", "endDate", "duePaise",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
/** Field -> column number in the uploaded file. */
export type Mapping = Partial<Record<ImportField, number>>;

const GUESSES: Record<ImportField, RegExp> = {
  name: /^(member|full|customer|client)?\s*name$/i,
  phone: /^(phone|mobile|contact|whatsapp)(\s*(no|number|num))?\.?$/i,
  email: /e-?mail/i,
  gender: /gender|sex/i,
  dateOfBirth: /birth|^dob$/i,
  address: /address/i,
  emergencyName: /emergency.*(name|person)/i,
  emergencyPhone: /emergency.*(phone|mobile|no|number)|^emergency contact$/i,
  joinedOn: /join|admission/i,
  notes: /note|remark/i,
  planName: /plan|package|membership( type| name)?$/i,
  startDate: /start|from/i,
  endDate: /end|expir|valid|till/i,
  duePaise: /due|balance|pending/i,
};

export function guessMapping(headers: string[]): Mapping {
  const mapping: Mapping = {};
  const used = new Set<number>();
  for (const field of IMPORT_FIELDS) {
    const index = headers.findIndex((h, i) => !used.has(i) && GUESSES[field].test(h.trim()));
    if (index >= 0) {
      mapping[field] = index;
      used.add(index);
    }
  }
  return mapping;
}

/** Accepts 2026-01-31, 31/01/2026, 31-1-26 and 31 Jan 2026. Day always comes before month. */
export function parseImportDate(input: string): string | null {
  const s = input.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return iso(m[1], m[2], m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(s);
  if (m) return iso(fullYear(m[3]), m[2], m[1]);
  m = /^(\d{1,2})[\s-]([a-z]{3})[a-z]*[\s,-]+(\d{4}|\d{2})$/i.exec(s);
  if (m) {
    const month = "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(m[2].toLowerCase()) / 3 + 1;
    return Number.isInteger(month) && month >= 1 ? iso(fullYear(m[3]), String(month), m[1]) : null;
  }
  return null;
}
const fullYear = (y: string) => (y.length === 4 ? y : Number(y) > 40 ? `19${y}` : `20${y}`);
const iso = (y: string, m: string, d: string) => `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
