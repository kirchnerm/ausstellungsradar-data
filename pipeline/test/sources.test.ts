import { describe, it, expect } from 'vitest';
import { carryOver, collect, scrapeGalerien, scrapeMuseumsufer, type Source, type SourceContext } from '../src/sources';
import { MU_LIST_PAGES } from '../src/museumsufer';
import type { Candidate, Feed, SourceId, SourceResult } from '../src/types';

const ctx = (pages: Record<string, string>, over: Partial<SourceContext> = {}): SourceContext & { logs: string[]; warnings: string[] } => {
  const logs: string[] = [], warnings: string[] = [];
  return {
    today: '2026-12-29', overrides: {}, index: null, known: new Set(), logs, warnings,
    log: (m) => logs.push(m), warn: (m) => warnings.push(m),
    fetch: async (url) => {
      if (!(url in pages)) throw new Error(`HTTP 404 für ${url}`);
      return new Response(pages[url]);
    },
    ...over,
  };
};

const MU = 'https://www.museumsufer.de/de/ausstellungen-und-veranstaltungen/ausstellungen';
const tile = (slug: string) => `<a href="/de/ausstellungen-und-veranstaltungen/ausstellungen/${slug}/"><div class="teaserBox"></div></a>`;
const page = (title: string, dates: string, museum = 'TOWER MMK – MUSEUM MMK FÜR MODERNE KUNST') => `<div class="imageContainer"><a href="/media/titleimage/a.jpg" data-toggle="lightbox"></a></div>
<div class="bildArtikelTextContainer"><h1>${title}</h1><div class="teaserText"><p>${dates}</p></div></div>
<div id="pageContent"><div class="textPanel"><p>Text zu ${title}.</p></div>
<address><a href="https://www.google.de/maps?q=x" class="externelLink">Karte</a><br /><br />${museum}<br>Taunustor 1<br />60311 Frankfurt<br>
<span class="weekDay">DI-SO</span><span class="hour"> 10-18 Uhr</span><br></address></div>`;

describe('scrapeMuseumsufer', () => {
  it('builds candidates, venues and hours; skips ended and open-ended exhibitions', async () => {
    const c = ctx({
      [MU_LIST_PAGES[0]]: tile('laeuft') + tile('vorbei'),
      [MU_LIST_PAGES[1]]: tile('kommt') + tile('laeuft') + tile('offen'),
      [`${MU}/laeuft/`]: page('Läuft', '3. Oktober 2026 - 3. Januar 2027'),
      [`${MU}/vorbei/`]: page('Vorbei', '1. Mai 2026 - 28. Dezember 2026'),
      [`${MU}/kommt/`]: page('Kommt', '30. Januar - 2. Mai 2027', 'Städel Museum'),
      [`${MU}/offen/`]: page('Offen', 'Ab 29. Oktober 2025'),
    }, { overrides: { aliases: { 'tower-mmk-museum-mmk-fur-moderne-kunst': 'tower-mmk' }, venues: { 'tower-mmk': { name: 'TOWER MMK' } } } });
    const r = await scrapeMuseumsufer(c);

    expect(r.candidates.map((x) => [x.id, x.venueId, x.start, x.end])).toEqual([
      ['mu-laeuft', 'tower-mmk', '2026-10-03', '2027-01-03'],
      ['mu-kommt', 'stadel-museum', '2027-01-30', '2027-05-02'],
    ]);
    expect(r.candidates[0]).toMatchObject({
      source: 'mu', title: 'Läuft', teaser: 'Text zu Läuft.', paragraphs: ['Text zu Läuft.'], sourceUrl: `${MU}/laeuft/`,
      imageSrc: { url: 'https://www.museumsufer.de/media/titleimage/a.jpg' },
    });
    expect(r.venues['tower-mmk']).toEqual({ id: 'tower-mmk', name: 'TOWER MMK', type: 'M', street: 'Taunustor 1', zip: '60311', city: 'Frankfurt am Main' });
    expect(r.hours).toEqual({ 'tower-mmk': 'Tu-Su 10:00-18:00', 'stadel-museum': 'Tu-Su 10:00-18:00' });
    expect([...c.known].sort()).toEqual(['stadel-museum', 'tower-mmk']);
    expect(c.logs.some((m) => m.includes('offen'))).toBe(true);
    expect(c.warnings).toEqual([]);
  });

  it('fails as a whole when a page is missing', async () => {
    await expect(scrapeMuseumsufer(ctx({ [MU_LIST_PAGES[0]]: tile('a'), [MU_LIST_PAGES[1]]: '' }))).rejects.toThrow('404');
  });
});

describe('scrapeGalerien', () => {
  it('builds candidates with gallery as default type and reuses known venues', async () => {
    const event = (id: string, title: string, end: string, addressTitle: string) => ({
      id, title, fullUrl: `/kalender/${id}`, startDate: Date.parse('2026-12-04T12:00:00+01:00'), endDate: Date.parse(`${end}T12:00:00+01:00`),
      location: { addressTitle, addressLine1: '2 Kurt-Schumacher-Straße', addressLine2: 'Frankfurt am Main, Hessen, 60311' }, body: '<p>Text.</p>',
    });
    const c = ctx({ 'https://www.frankfurtexperience.art/kalender?format=json': JSON.stringify({ upcoming: [
      event('a', 'Paper', '2027-02-06', 'Jacky Strenz'), event('b', 'Vorbei', '2026-12-20', 'Jacky Strenz'), event('c', 'Neu', '2027-01-09', 'Galerie Greulich'),
    ] }) }, { known: new Set(['jacky-strenz-galerie']) });
    const r = await scrapeGalerien(c);

    expect(r.candidates.map((x) => [x.id, x.venueId, x.end])).toEqual([['gf-a', 'jacky-strenz-galerie', '2027-02-06'], ['gf-c', 'galerie-greulich', '2027-01-09']]);
    expect(r.candidates[0]).toMatchObject({ source: 'gf', teaser: 'Text.', sourceUrl: 'https://www.frankfurtexperience.art/kalender/a', imageSrc: undefined });
    expect(r.venues['galerie-greulich']).toEqual({ id: 'galerie-greulich', name: 'Galerie Greulich', type: 'G', street: 'Kurt-Schumacher-Straße 2', zip: '60311', city: 'Frankfurt am Main' });
    expect(c.warnings).toEqual([]);
  });
});

describe('carryOver', () => {
  const previous: Feed = {
    version: 1, generatedAt: 'x',
    venues: { v: { id: 'v', name: 'V', type: 'M', hours: [[], [], [], [], [], [], []] } },
    exhibitions: [
      { id: 'mu-a', title: 'A', start: '2026-10-01', end: '2027-01-10', venueId: 'v', teaser: 't', paragraphs: [], sourceUrl: 'u', firstSeen: '2026-10-01', image: { thumb: 'images/a-thumb.jpg', full: 'images/a-full.jpg' } },
      { id: 'mu-b', title: 'B', start: '2026-10-01', end: '2026-12-28', venueId: 'v', teaser: '', paragraphs: [], sourceUrl: 'u', firstSeen: '2026-10-01' },
      { id: 'kf-1', title: 'C', start: '2026-10-01', end: '2027-01-10', venueId: 'v', teaser: '', paragraphs: [], sourceUrl: 'u', firstSeen: '2026-10-01' },
      { id: 'mu-c', title: 'D', start: '2026-10-01', end: '2027-01-10', venueId: 'weg', teaser: '', paragraphs: [], sourceUrl: 'u', firstSeen: '2026-10-01' },
    ],
  };

  it('returns the still running entries of one source with their venues', () => {
    const r = carryOver(previous, 'mu', '2026-12-29');
    expect(r.candidates).toEqual([{ source: 'mu', id: 'mu-a', title: 'A', start: '2026-10-01', end: '2027-01-10', venueId: 'v', teaser: 't', paragraphs: [], sourceUrl: 'u', image: { thumb: 'images/a-thumb.jpg', full: 'images/a-full.jpg' } }]);
    expect(r.venues).toEqual({ v: previous.venues.v });
  });

  it('is empty without a previous feed', () => {
    expect(carryOver(null, 'gf', '2026-12-29')).toEqual({ candidates: [], venues: {}, hours: {} });
  });
});

describe('collect', () => {
  const cand = (source: SourceId, n: string): Candidate =>
    ({ source, id: `${source}-${n}`, title: n, start: '2026-12-01', end: '2027-01-31', venueId: 'v', teaser: '', paragraphs: [], sourceUrl: 'u' });
  const ok = (id: SourceId, result: Partial<SourceResult>): Source =>
    ({ id, name: `${id}.example`, scrape: async () => ({ candidates: [], venues: {}, hours: {}, ...result }) });
  const yesterday: Feed = {
    version: 1, generatedAt: 'x', venues: { v: { id: 'v', name: 'Vortag', type: 'M' } },
    exhibitions: ['a', 'b', 'c'].map((n) => { const { source: _source, ...e } = cand('mu', n); return { ...e, firstSeen: '2026-12-01' }; }),
  };

  it('joins the sources; the first one wins for venues and hours', async () => {
    const c = ctx({});
    const all = await collect([
      ok('kf', { candidates: [cand('kf', '1')], venues: { v: { id: 'v', name: 'KF', type: 'M' } } }),
      ok('mu', { candidates: [cand('mu', 'x')], venues: { v: { id: 'v', name: 'MU', type: 'G', street: 'S 1' } }, hours: { v: 'Tu-Su 10:00-18:00' } }),
      ok('gf', { hours: { v: 'Mo 09:00-10:00' } }),
    ], null, () => c);
    expect(all.candidates.map((x) => x.id)).toEqual(['kf-1', 'mu-x']);
    expect(all.venues).toEqual({ v: { id: 'v', name: 'KF', type: 'M', street: 'S 1' } });
    expect(all.hours).toEqual({ v: 'Tu-Su 10:00-18:00' });
    expect(c.warnings).toEqual([]);
  });

  it('keeps yesterday\'s entries of a failing source and carries on', async () => {
    const c = ctx({});
    const broken: Source = { id: 'mu', name: 'museumsufer.de', scrape: async () => { throw new Error('HTTP 403 für https://x'); } };
    const all = await collect([ok('kf', { candidates: [cand('kf', '1')] }), broken, ok('gf', { candidates: [cand('gf', '9')] })], yesterday, () => c);
    expect(all.candidates.map((x) => x.id)).toEqual(['kf-1', 'mu-a', 'mu-b', 'mu-c', 'gf-9']);
    expect(all.venues.v.name).toBe('Vortag');
    expect(c.warnings).toEqual(['Quelle museumsufer.de fehlgeschlagen (HTTP 403 für https://x) – 3 Einträge vom Vortag übernommen.']);
  });

  it('treats a source that is suddenly empty as failed, but not one that was empty before', async () => {
    const c = ctx({});
    const all = await collect([ok('mu', {}), ok('gf', {})], yesterday, () => c);
    expect(all.candidates.map((x) => x.id)).toEqual(['mu-a', 'mu-b', 'mu-c']);
    expect(c.warnings).toHaveLength(1);
    expect(c.warnings[0]).toMatch(/^Quelle mu\.example fehlgeschlagen \(keine Einträge gefunden/);
  });
});
