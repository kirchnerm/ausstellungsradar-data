import type { ParsedTitle } from './types';

const MONTHS: Record<string, number> = {
  januar: 1, februar: 2, 'märz': 3, maerz: 3, april: 4, mai: 5, juni: 6,
  juli: 7, august: 8, september: 9, oktober: 10, november: 11, dezember: 12,
};

const L = 'A-Za-zÄÖÜäöüß';
const RE = new RegExp(
  '^\\s*["„“]?(.+?)["“”]?\\s+vo[mn]\\s+' +
  '(\\d{1,2})\\.\\s*(?:([' + L + ']+)\\s*)?(\\d{4})?\\s*' +
  'bis\\s+(\\d{1,2})\\.\\s*([' + L + ']+)\\s*(\\d{4})\\s+' +
  '(?:(?:in der|in dem|im|in|bei|an der|am|auf der|auf dem|vom|von der|von|der|die|das)\\s+)?' +
  '(.+?)\\s*$'
);

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

export function parseTitle(raw: string): ParsedTitle | null {
  const m = RE.exec(raw);
  if (!m) return null;
  const [, title, fromDay, fromMonthName, fromYearStr, toDay, toMonthName, toYearStr, venueName] = m;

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

  return {
    title: title.trim(),
    start: iso(fromYear, fromMonth, Number(fromDay)),
    end: iso(toYear, toMonth, Number(toDay)),
    venueName: venueName.trim(),
  };
}
