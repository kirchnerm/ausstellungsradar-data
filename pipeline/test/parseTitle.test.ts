import { describe, it, expect } from 'vitest';
import { parseTitle } from '../src/parseTitle';

describe('parseTitle', () => {
  it('parses title with year only at the end', () => {
    expect(parseTitle('"Eva Weingärtner: the way in is the way out" vom 26. November bis 5. Dezember 2026 im Ausstellungsraum Becker'))
      .toEqual({ title: 'Eva Weingärtner: the way in is the way out', start: '2026-11-26', end: '2026-12-05', venueName: 'Ausstellungsraum Becker' });
  });

  it('parses both years', () => {
    expect(parseTitle('"Bühne frei für Athena. Das Parthenon Puzzle" vom 18. November 2026 bis 25. Juli 2027 im Liebieghaus'))
      .toEqual({ title: 'Bühne frei für Athena. Das Parthenon Puzzle', start: '2026-11-18', end: '2027-07-25', venueName: 'Liebieghaus' });
  });

  it('infers previous year when start month is after end month', () => {
    expect(parseTitle('"Winter" vom 20. Dezember bis 10. Januar 2027 in der FILIALE')?.start).toBe('2026-12-20');
  });

  it('accepts "von" instead of "vom"', () => {
    expect(parseTitle('"Maria Magdalena Sin. Pray. Love." von 17. September 2026 bis 17. Januar 2027 im Städel Museum'))
      .toEqual({ title: 'Maria Magdalena Sin. Pray. Love.', start: '2026-09-17', end: '2027-01-17', venueName: 'Städel Museum' });
  });

  it('handles missing start month', () => {
    expect(parseTitle('"Kurz" vom 3. bis 5. Dezember 2026 in der FILIALE')?.start).toBe('2026-12-03');
  });

  it('handles März', () => {
    expect(parseTitle('"Frühling" vom 1. März bis 30. April 2027 im Portikus')?.start).toBe('2027-03-01');
  });

  it('keeps venue text after a "vom" prefix', () => {
    expect(parseTitle('"Grande Finale" vom 18. November bis 6. Dezember 2026 vom Frankfurter Künstlerclub im Nebbienschen Gartenhaus')?.venueName)
      .toBe('Frankfurter Künstlerclub im Nebbienschen Gartenhaus');
  });

  it('parses titles without quotes', () => {
    expect(parseTitle('Marianne Mispelaëre - From One Hand to Another vom 4. September bis 6. Dezember 2026 im basis')?.title)
      .toBe('Marianne Mispelaëre - From One Hand to Another');
  });

  it('returns null for entries without a date range', () => {
    expect(parseTitle('Veranstaltungskalender')).toBeNull();
    expect(parseTitle('Mehrere Ausstellungen ab 22. Oktober 2026 im ATELIERFRANKFURT')).toBeNull();
  });
});
