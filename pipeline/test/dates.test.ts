import { describe, it, expect } from 'vitest';
import { berlinDay, daysBetween, parseDateRange } from '../src/dates';

describe('parseDateRange', () => {
  it('reads German date ranges', () => {
    expect(parseDateRange('13. September 2026 - 14. Februar 2027 Museum Sinclair-Haus')).toEqual({ start: '2026-09-13', end: '2027-02-14' });
    expect(parseDateRange('30. Januar - 2. Mai 2027')).toEqual({ start: '2027-01-30', end: '2027-05-02' });
    expect(parseDateRange('21. März – 15. August 2027')).toEqual({ start: '2027-03-21', end: '2027-08-15' });
    expect(parseDateRange('20. Dezember bis 10. Januar 2027')).toEqual({ start: '2026-12-20', end: '2027-01-10' });
    expect(parseDateRange('3. - 5. Dezember 2026')).toEqual({ start: '2026-12-03', end: '2026-12-05' });
  });
  it('returns null without a complete range', () => {
    expect(parseDateRange('Ab 29. Oktober 2025')).toBeNull();
    expect(parseDateRange('12. Juni 2026 - Anfang 2027')).toBeNull();
    expect(parseDateRange('1. Foo - 2. Bar 2027')).toBeNull();
  });
});

describe('date helpers', () => {
  it('berlinDay uses the Berlin calendar day', () => {
    expect(berlinDay(Date.parse('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
    expect(berlinDay(new Date('2026-07-01T21:59:00Z'))).toBe('2026-07-01');
  });
  it('daysBetween counts days', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
  });
});
