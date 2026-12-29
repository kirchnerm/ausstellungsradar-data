import { daysBetween } from './dates';
import { normName } from './text';
import type { Candidate, SourceId } from './types';

// Dieselbe Ausstellung steht oft in mehreren Quellen. Hier werden die Einträge zusammengeführt:
// Inhalt aus der ranghöchsten Quelle, Lücken (Bild, Text) aus den anderen.

const STOP = new Set(['der', 'die', 'das', 'und', 'von', 'mit', 'ein', 'eine', 'aus', 'bei', 'fur', 'the', 'and', 'for']);
const words = (title: string) => new Set(normName(title).split(' ').filter((w) => w.length > 2 && !STOP.has(w)));

/** Anteil gemeinsamer Wörter am kürzeren Titel (0–1): „Gregor Kalus“ und „Gregor Kalus – Haltlos verbunden“ ergeben 1. */
export function titleSimilarity(a: string, b: string): number {
  const wa = words(a), wb = words(b);
  if (wa.size === 0 || wb.size === 0) return normName(a) === normName(b) ? 1 : 0;
  let common = 0;
  for (const w of wa) if (wb.has(w)) common++;
  return common / Math.min(wa.size, wb.size);
}

const SIMILAR = 0.6;
const DAY_TOLERANCE = 3;

const overlap = (a: Candidate, b: Candidate) => a.start <= b.end && b.start <= a.end;
const sameDates = (a: Candidate, b: Candidate) =>
  Math.abs(daysBetween(a.start, b.start)) <= DAY_TOLERANCE && Math.abs(daysBetween(a.end, b.end)) <= DAY_TOLERANCE;

export interface DedupeOptions {
  /** Quellen in Rangfolge; die erste liefert bei Dubletten den Inhalt. */
  priority: SourceId[];
  /** IDs im Feed vom Vortag: eine schon veröffentlichte ID bleibt, damit Merker und Erinnerungen in den Apps halten. */
  previousIds: ReadonlySet<string>;
  /** Liegen zwei Orte dicht beieinander? Erkennt Dubletten, wenn derselbe Ort unter zwei IDs läuft. */
  near?: (venueA: string, venueB: string) => boolean;
}

export function dedupe(candidates: Candidate[], opts: DedupeOptions): { exhibitions: Candidate[]; warnings: string[] } {
  const groups: Candidate[][] = [];
  const warnings: string[] = [];

  // Je Durchgang: Wie gut passt ein Eintrag zu einem schon aufgenommenen einer anderen Quelle? 0 = gar nicht.
  const passes: ((c: Candidate, m: Candidate) => number)[] = [
    // 1. gleicher Ort, überschneidender Zeitraum, ähnlicher Titel
    (c, m) => {
      const s = c.venueId === m.venueId && overlap(c, m) ? titleSimilarity(c.title, m.title) : 0;
      return s >= SIMILAR ? s : 0;
    },
    // 2. gleicher Ort, gleicher Zeitraum – auch wenn die Quellen die Ausstellung verschieden betiteln
    (c, m) => (c.venueId === m.venueId && sameDates(c, m) ? 1 : 0),
    // 3. gleicher Titel und Zeitraum an zwei Orts-IDs, die am selben Fleck liegen
    (c, m) => (c.venueId !== m.venueId && sameDates(c, m) && titleSimilarity(c.title, m.title) === 1 && opts.near?.(c.venueId, m.venueId) ? 1 : 0),
  ];

  for (const source of opts.priority) {
    let open = candidates.filter((c) => c.source === source);
    passes.forEach((score, pass) => {
      const rest: Candidate[] = [];
      for (const c of open) {
        let best: Candidate[] | undefined;
        let bestScore = 0;
        for (const g of groups) {
          // Je Quelle höchstens ein Eintrag pro Ausstellung – zwei Einträge derselben Quelle sind nie Dubletten.
          if (g.some((m) => m.source === source)) continue;
          const s = Math.max(...g.map((m) => score(c, m)));
          if (s > bestScore) { best = g; bestScore = s; }
        }
        if (!best) { rest.push(c); continue; }
        if (pass === 2) {
          warnings.push(`"${c.title}" steht unter zwei Orts-IDs (${best[0].venueId} / ${c.venueId}) – vermutlich derselbe Ort. Bitte Alias in data/overrides.json ergänzen.`);
        }
        best.push(c);
      }
      open = rest;
    });
    for (const c of open) groups.push([c]);
  }

  const exhibitions = groups.map((g) => {
    const [first] = g;
    const withImage = g.find((m) => m.image || m.imageSrc);
    return {
      ...first,
      id: g.find((m) => opts.previousIds.has(m.id))?.id ?? first.id,
      teaser: first.teaser || g.find((m) => m.teaser)?.teaser || '',
      paragraphs: first.paragraphs.length > 0 ? first.paragraphs : g.find((m) => m.paragraphs.length > 0)?.paragraphs ?? [],
      image: withImage?.image,
      imageSrc: withImage?.imageSrc,
    };
  });
  return { exhibitions, warnings };
}
