import { describe, it, expect } from 'vitest';
import { parseGalerien } from '../src/galerien';

// Zeitpunkte in Millisekunden, wie der Kalender sie liefert (Berliner Zeit: 19.11.2026 bzw. 31.12.2026)
const START = Date.parse('2026-11-19T09:00:00+01:00');
const END = Date.parse('2026-12-31T23:00:00+01:00');

const block = (inner: string) => `<div class="sqs-block website-component-block"><div class="sqs-block-content">${inner}</div></div>`;
const event = (over: Record<string, unknown> = {}) => ({
  id: '6ab27ff67132e007def48c8a',
  title: 'Gregor Kalus',
  fullUrl: '/kalender/gregor-kalus',
  assetUrl: 'https://images.squarespace-cdn.com/content/v1/x/kalus.jpg',
  startDate: START,
  endDate: END,
  location: { addressTitle: 'Schlieder Contemporary', addressLine1: '32 Berliner Straße', addressLine2: 'Frankfurt am Main, Hessen, 60311', mapLat: 50.1120935, mapLng: 8.6826855 },
  body: block('<h2>Haltlos verbunden</h2><p>19.11.–31.12.2026<br>Gregor Kalus<br>Schlieder Contemporary</p>'
    + '<p>Im Fokus der Ausstellung stehen Werke aus der Serie „People“.</p><p></p><p>Eröffnung: Donnerstag, 19. November 2026, 18 Uhr</p>')
    + block('<p>Schlieder Contemporary<br>Berliner Str. 32<br>60311 Frankfurt am Main</p><p>Kontakt: Sylvia Schlieder<br>Telefon: +49 174 000<br>E-Mail: art@example.org</p>'),
  ...over,
});

describe('parseGalerien', () => {
  it('reads a calendar entry', () => {
    expect(parseGalerien({ upcoming: [event()], past: [event({ id: 'alt' })] })).toEqual([{
      id: '6ab27ff67132e007def48c8a',
      title: 'Gregor Kalus – Haltlos verbunden',
      start: '2026-11-19',
      end: '2026-12-31',
      address: { name: 'Schlieder Contemporary', street: 'Berliner Straße 32', zip: '60311', city: 'Frankfurt am Main' },
      paragraphs: ['Im Fokus der Ausstellung stehen Werke aus der Serie „People“.', 'Eröffnung: Donnerstag, 19. November 2026, 18 Uhr'],
      imageUrl: 'https://images.squarespace-cdn.com/content/v1/x/kalus.jpg?format=1500w',
      sourceUrl: 'https://www.frankfurtexperience.art/kalender/gregor-kalus',
    }]);
  });

  it('cleans titles and prefers the exhibition title for group shows', () => {
    const titles = (over: Record<string, unknown>) => parseGalerien({ upcoming: [event(over)] })[0].title;
    expect(titles({ title: 'Raffaele Cioffi<span class="x"> </span> (Kopie)', body: '' })).toBe('Raffaele Cioffi');
    expect(titles({ title: 'Christiane Feser&nbsp;', body: '' })).toBe('Christiane Feser');
    expect(titles({ title: 'Group show', body: block('<p>Paper Works</p><p>06.11.2026–01.2027 Group show</p><p>Text</p>') })).toBe('Paper Works');
    // Titel steht schon im Kalendertitel
    expect(titles({ title: 'Jamel Shabazz. New York Vibes', body: block('<p>Jamel Shabazz. New York Vibes</p><p>03.09.2026 - 17.01.2027</p>') })).toBe('Jamel Shabazz. New York Vibes');
    // kein Ausstellungstitel: der Text beginnt gleich mit dem Zeitraum
    expect(titles({ title: 'Markus Oehlen', body: block('<p>05.12.2026 - 09.01.2027 Markus Oehlen</p><p>Zur Feier seines 70. Geburtstags …</p>') })).toBe('Markus Oehlen');
  });

  it('normalises addresses', () => {
    const address = (location: Record<string, unknown>) => parseGalerien({ upcoming: [event({ location })] })[0].address;
    expect(address({ addressTitle: ' E30 Gallery ', addressLine1: 'Fahrgasse 5', addressLine2: 'Frankfurt am Main, Hessen, 60311' }))
      .toEqual({ name: 'E30 Gallery', street: 'Fahrgasse 5', zip: '60311', city: 'Frankfurt am Main' });
    expect(address({ addressTitle: 'Hübner &#43; Hübner', addressLine1: '46 B Schäfergasse', addressLine2: 'Eschborn, Hessen, 65760' }))
      .toEqual({ name: 'Hübner + Hübner', street: 'Schäfergasse 46 B', zip: '65760', city: 'Eschborn' });
    expect(address({ addressTitle: 'Ohne Anschrift' })).toEqual({ name: 'Ohne Anschrift', street: undefined, zip: undefined, city: undefined });
  });

  it('drops language markers and skips incomplete entries', () => {
    const body = block('<p>Wendungen</p><p>04.11.2026–23.01.2027 Christiane Feser</p><p>DE</p><p>Mit Wendungen präsentiert die Galerie …</p>')
      + block('<p>Galerie Anita Beckers Braubachstraße 9, 60311 Frankfurt am Main</p><p>Telefon: +069 000</p>');
    expect(parseGalerien({ upcoming: [event({ body })] })[0].paragraphs).toEqual(['Mit Wendungen präsentiert die Galerie …']);
    expect(parseGalerien({ upcoming: [event({ location: {} }), event({ endDate: undefined }), event({ id: undefined })] })).toEqual([]);
  });

  it('fails loudly when the format changes', () => {
    expect(() => parseGalerien({ items: [] })).toThrow(/upcoming/);
    expect(() => parseGalerien(null)).toThrow(/upcoming/);
  });
});
