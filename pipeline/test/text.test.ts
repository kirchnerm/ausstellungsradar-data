import { describe, it, expect } from 'vitest';
import { clean, normName, slug, teaserFrom } from '../src/text';

describe('text helpers', () => {
  it('clean removes soft hyphens and collapses whitespace', () => {
    expect(clean('  Künstler­club \n\t im  Haus ')).toBe('Künstlerclub im Haus');
  });
  it('normName strips diacritics and punctuation', () => {
    expect(normName('Frankfurter Künstlerclub e.V.')).toBe('frankfurter kunstlerclub e v');
    expect(normName('Weißfrauenkirche')).toBe('weissfrauenkirche');
  });
  it('slug joins with dashes', () => {
    expect(slug('Städel Museum')).toBe('stadel-museum');
    expect(slug('Frankfurter Künstlerclub e.V.')).toBe('frankfurter-kunstlerclub-e-v');
  });
  it('clean removes zero-width characters', () => {
    expect(clean(`Ihre${String.fromCharCode(0x200b)}${String.fromCharCode(0x200b)} Bewegungen${String.fromCharCode(0xfeff)}`)).toBe('Ihre Bewegungen');
  });
  it('teaserFrom takes the first paragraph and cuts at a word', () => {
    expect(teaserFrom([])).toBe('');
    expect(teaserFrom(['Kurz.', 'Zweiter Absatz.'])).toBe('Kurz.');
    const long = teaserFrom(['Eine Wahlurne, ein Wappentier, ein Verdienstorden: drei Objekte'], 40);
    expect(long).toBe('Eine Wahlurne, ein Wappentier, ein …');
  });
});
