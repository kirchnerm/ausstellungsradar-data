export const MONTHS: Record<string, number> = {
  januar: 1, februar: 2, 'märz': 3, maerz: 3, april: 4, mai: 5, juni: 6,
  juli: 7, august: 8, september: 9, oktober: 10, november: 11, dezember: 12,
};

const pad = (n: number) => String(n).padStart(2, '0');
export const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** Teile eines Zeitraums wie „18. November [2026] bis 6. Dezember 2026“ → ISO-Daten; Monat und Jahr des Beginns dürfen fehlen. */
export function resolveRange(
  fromDay: string, fromMonthName: string | undefined, fromYearStr: string | undefined,
  toDay: string, toMonthName: string, toYearStr: string,
): { start: string; end: string } | null {
  const toMonth = MONTHS[toMonthName.toLowerCase()];
  if (!toMonth) return null;
  let fromMonth = toMonth;
  if (fromMonthName) {
    const fm = MONTHS[fromMonthName.toLowerCase()];
    if (!fm) return null;
    fromMonth = fm;
  }
  const toYear = Number(toYearStr);
  const fromYear = fromYearStr ? Number(fromYearStr) : fromMonth > toMonth ? toYear - 1 : toYear;
  return { start: iso(fromYear, fromMonth, Number(fromDay)), end: iso(toYear, toMonth, Number(toDay)) };
}

const L = 'A-Za-zÄÖÜäöüß';
const RANGE = new RegExp(
  '(\\d{1,2})\\.\\s*(?:([' + L + ']+)\\s*)?(\\d{4})?\\s*(?:-|–|—|bis)\\s*(\\d{1,2})\\.\\s*([' + L + ']+)\\s*(\\d{4})',
);

/** Erster Zeitraum im Text, z. B. „30. Januar - 2. Mai 2027“ oder „13. September 2026 – 14. Februar 2027“. */
export function parseDateRange(text: string): { start: string; end: string } | null {
  const m = RANGE.exec(text);
  return m ? resolveRange(m[1], m[2], m[3], m[4], m[5], m[6]) : null;
}

const BERLIN_DAY = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });

/** Berliner Kalendertag (JJJJ-MM-TT) eines Zeitpunkts. */
export const berlinDay = (t: Date | number): string => BERLIN_DAY.format(t);

const DAY_MS = 86_400_000;
export const daysBetween = (a: string, b: string): number => (Date.parse(b) - Date.parse(a)) / DAY_MS;
