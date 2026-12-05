import { describe, it, expect } from 'vitest';
import { finalizeFeed, validateFeed, sameContent, berlinToday } from '../src/build';
import type { Exhibition, Feed, Venue } from '../src/types';

const venue = (id: string): Venue => ({ id, name: id, type: 'G' });
const ex = (id: string, end: string, venueId = 'v1'): Omit<Exhibition, 'firstSeen'> =>
  ({ id, title: id, start: '2026-11-01', end, venueId, teaser: '', paragraphs: [], sourceUrl: 'u' });

describe('finalizeFeed', () => {
  const previous: Feed = {
    version: 1, generatedAt: 'old', venues: { v1: venue('v1') },
    exhibitions: [{ ...ex('a', '2026-12-31'), firstSeen: '2026-11-02' }],
  };
  const feed = finalizeFeed({
    exhibitions: [ex('b', '2026-12-10'), ex('a', '2026-12-31'), ex('old', '2026-12-01')],
    venues: { v1: venue('v1'), unused: venue('unused') },
    previous, today: '2026-12-05', now: new Date('2026-12-05T03:00:00Z'),
  });

  it('keeps firstSeen for known, sets today for new, drops past, sorts by end', () => {
    expect(feed.exhibitions.map((e) => [e.id, e.firstSeen])).toEqual([['b', '2026-12-05'], ['a', '2026-11-02']]);
  });
  it('drops unreferenced venues', () => {
    expect(Object.keys(feed.venues)).toEqual(['v1']);
  });
  it('sameContent ignores generatedAt', () => {
    expect(sameContent(feed, { ...feed, generatedAt: 'other' })).toBe(true);
  });
});

describe('validateFeed', () => {
  const make = (n: number): Feed => ({
    version: 1, generatedAt: 'x', venues: { v1: venue('v1') },
    exhibitions: Array.from({ length: n }, (_, i) => ({ ...ex(`e${i}`, '2026-12-31'), firstSeen: '2026-12-01' })),
  });
  it('accepts a healthy feed', () => expect(validateFeed(make(30), make(32))).toEqual([]));
  it('rejects too few entries', () => expect(validateFeed(make(5), null)[0]).toContain('Nur 5'));
  it('rejects big drops', () => expect(validateFeed(make(20), make(40))[0]).toContain('Vortag'));
  it('rejects missing venues and bad dates', () => {
    const f = make(20);
    f.exhibitions[0] = { ...f.exhibitions[0], venueId: 'nope' };
    f.exhibitions[1] = { ...f.exhibitions[1], start: '2027-01-01', end: '2026-12-31' };
    const errors = validateFeed(f, null);
    expect(errors.some((e) => e.includes('nope'))).toBe(true);
    expect(errors.some((e) => e.includes('e1'))).toBe(true);
  });
});

describe('berlinToday', () => {
  it('uses Europe/Berlin', () => expect(berlinToday(new Date('2026-12-05T23:30:00Z'))).toBe('2026-12-06'));
});
