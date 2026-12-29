import { describe, it, expect } from 'vitest';
import { dedupe, titleSimilarity } from '../src/dedupe';
import type { Candidate, SourceId } from '../src/types';

const c = (source: SourceId, n: string, over: Partial<Candidate> = {}): Candidate => ({
  source, id: `${source}-${n}`, title: 'Maria Magdalena', start: '2026-09-17', end: '2027-01-17', venueId: 'stadel-museum',
  teaser: `${source} teaser`, paragraphs: [`${source} text`], sourceUrl: `https://${source}.example/${n}`, ...over,
});
const run = (candidates: Candidate[], previousIds: string[] = [], near?: (a: string, b: string) => boolean) =>
  dedupe(candidates, { priority: ['kf', 'mu', 'gf'], previousIds: new Set(previousIds), near });

describe('titleSimilarity', () => {
  it('compares the words of the shorter title', () => {
    expect(titleSimilarity('Gregor Kalus - Haltlos verbunden', 'Gregor Kalus')).toBe(1);
    expect(titleSimilarity('MARKUS OEHLEN', 'Markus Oehlen')).toBe(1);
    expect(titleSimilarity('Maria Magdalena', 'Maria Stuart')).toBe(0.5);
    expect(titleSimilarity('Paper Works', 'Group show')).toBe(0);
    expect(titleSimilarity('A–Z', 'A-Z')).toBe(1);
  });
});

describe('dedupe', () => {
  it('merges the same exhibition from two sources, content from the first', () => {
    const { exhibitions, warnings } = run([
      c('mu', 'x', { title: 'Maria Magdalena. Sin. Pray. Love.', start: '2026-09-16' }),
      c('kf', '1'),
    ]);
    expect(exhibitions).toHaveLength(1);
    expect(exhibitions[0]).toMatchObject({ id: 'kf-1', source: 'kf', title: 'Maria Magdalena', teaser: 'kf teaser' });
    expect(warnings).toEqual([]);
  });

  it('keeps an id that was already published', () => {
    const both = [c('kf', '1'), c('mu', 'x')];
    expect(run(both, ['mu-x']).exhibitions[0]).toMatchObject({ id: 'mu-x', source: 'kf', teaser: 'kf teaser' });
    expect(run(both, ['mu-x', 'kf-1']).exhibitions[0].id).toBe('kf-1');
  });

  it('fills missing image and text from the other source', () => {
    const { exhibitions } = run([
      c('kf', '1', { teaser: '', paragraphs: [] }),
      c('mu', 'x', { imageSrc: { url: 'https://mu.example/x.jpg', key: 'k' } }),
    ]);
    expect(exhibitions[0]).toMatchObject({ id: 'kf-1', teaser: 'mu teaser', paragraphs: ['mu text'], imageSrc: { key: 'k' } });
  });

  it('keeps different exhibitions at the same venue apart', () => {
    const { exhibitions } = run([
      c('kf', '1'),
      c('mu', 'x', { title: 'Willkommen im Paradies', start: '2027-02-24', end: '2027-06-27' }),
      c('mu', 'y', { title: 'Maria Magdalena', start: '2027-02-01', end: '2027-03-01' }), // gleicher Titel, anderer Zeitraum
      c('mu', 'z', { venueId: 'liebieghaus' }),                                           // anderer Ort, nicht benachbart
    ]);
    expect(exhibitions.map((e) => e.id)).toEqual(['kf-1', 'mu-x', 'mu-y', 'mu-z']);
  });

  it('never merges two entries of one source', () => {
    expect(run([c('kf', '1'), c('kf', '2')]).exhibitions).toHaveLength(2);
  });

  it('matches by dates when titles differ, title matches first', () => {
    // Die Galerie zeigt zwei Ausstellungen im selben Zeitraum; kf kennt nur eine und nennt sie anders.
    const { exhibitions } = run([
      c('kf', '1', { title: 'Papierarbeiten', venueId: 'g' }),
      c('gf', 'a', { title: 'Group show', venueId: 'g' }),
      c('gf', 'b', { title: 'Papierarbeiten – Neue Blätter', venueId: 'g' }),
    ]);
    expect(exhibitions.map((e) => e.id)).toEqual(['kf-1', 'gf-a']);
  });

  it('merges across two venue ids only for neighbours with equal title and dates, and reports it', () => {
    const pair = [c('kf', '1', { venueId: 'jacky-strenz-galerie' }), c('gf', 'a', { venueId: 'strenz' })];
    expect(run(pair).exhibitions).toHaveLength(2);
    expect(run(pair, [], () => false).exhibitions).toHaveLength(2);
    const { exhibitions, warnings } = run(pair, [], () => true);
    expect(exhibitions.map((e) => e.id)).toEqual(['kf-1']);
    expect(warnings[0]).toContain('jacky-strenz-galerie / strenz');
    // benachbart, aber anderer Zeitraum
    expect(run([pair[0], { ...pair[1], end: '2027-03-01' }], [], () => true).exhibitions).toHaveLength(2);
  });
});
