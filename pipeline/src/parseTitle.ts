import { resolveRange } from './dates';
import type { ParsedTitle } from './types';

const L = 'A-Za-zÄÖÜäöüß';
const RE = new RegExp(
  '^\\s*["„“]?(.+?)["“”]?\\s+vo[mn]\\s+' +
  '(\\d{1,2})\\.\\s*(?:([' + L + ']+)\\s*)?(\\d{4})?\\s*' +
  'bis\\s+(\\d{1,2})\\.\\s*([' + L + ']+)\\s*(\\d{4})\\s+' +
  '(?:(?:in der|in dem|im|in|bei|an der|am|auf der|auf dem|vom|von der|von|der|die|das)\\s+)?' +
  '(.+?)\\s*$'
);

export function parseTitle(raw: string): ParsedTitle | null {
  const m = RE.exec(raw);
  if (!m) return null;
  const [, title, fromDay, fromMonthName, fromYearStr, toDay, toMonthName, toYearStr, venueName] = m;
  const range = resolveRange(fromDay, fromMonthName, fromYearStr, toDay, toMonthName, toYearStr);
  if (!range) return null;
  return { title: title.trim(), ...range, venueName: venueName.trim() };
}
