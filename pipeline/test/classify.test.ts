import { describe, it, expect } from 'vitest';
import { parseCategoryLinks } from '../src/parseCategories';
import { CategoryIndex, classify } from '../src/classify';

const MUSEUMS = `<div id="HauptInhalt">
  <a href="https://www.staedelmuseum.de/de/">Städel Museum</a>
  <a href="https://www.mmk.art/de/visit/tower">TOWER MMK</a>
  <a href="https://www.mmk.art/de/visit/zollamt">ZOLLAMT MMK</a>
  <a href="javascript:__doPostBack('x','')">Zurück</a>
</div><a href="https://frankfurt.de">Logo</a>`;

const SPACES = `<div id="HauptInhalt">
  <a href="https://basis-frankfurt.de/">basis e.V.</a>
  <a href="https://kfw-stiftung.de/villa-102">Villa 102 der KfW Stiftung</a>
  <a href="https://www.instagram.com/marsfrankfurt/?hl=de">MARS</a>
</div>`;

describe('parseCategoryLinks', () => {
  it('only takes external links inside the main content', () => {
    const links = parseCategoryLinks(MUSEUMS, 'M');
    expect(links.map((l) => l.name)).toEqual(['Städel Museum', 'TOWER MMK', 'ZOLLAMT MMK']);
    expect(links.every((l) => l.type === 'M')).toBe(true);
  });
});

describe('classify', () => {
  const index = new CategoryIndex([...parseCategoryLinks(MUSEUMS, 'M'), ...parseCategoryLinks(SPACES, 'A')]);

  it('matches by host', () => {
    expect(classify('Städel Museum', 'https://staedelmuseum.de/', index)).toBe('M');
    expect(classify('basis e.V.', 'https://www.basis-frankfurt.de', index)).toBe('A');
  });
  it('matches shared hosts when all links agree', () => {
    expect(classify('TOWER MMK', 'https://www.mmk.art/', index)).toBe('M');
  });
  it('matches by name when there is no website', () => {
    expect(classify('Villa 102 der KfW Stiftung', undefined, index)).toBe('A');
  });
  it('ignores generic hosts like instagram', () => {
    expect(classify('Some Gallery', 'https://www.instagram.com/somegallery/', index)).toBe('G');
  });
  it('falls back to gallery by name', () => {
    expect(classify('Galerie Leuenroth', 'https://galerieleuenroth.de/', index)).toBe('G');
    expect(classify('Bernhard Knaus Fine Art GmbH', 'https://bernhardknaus.com', index)).toBe('G');
  });
  it('returns undefined when unknown', () => {
    expect(classify('Zentralbibliothek', undefined, index)).toBeUndefined();
  });
});
