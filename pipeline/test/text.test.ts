import { describe, it, expect } from 'vitest';
import { clean, normName, slug } from '../src/text';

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
});
