import { describe, it, expect } from 'vitest';
import { resolveVenue, mergeVenue } from '../src/venues';
import { CategoryIndex } from '../src/classify';

const index = new CategoryIndex([{ url: 'https://www.staedelmuseum.de/', name: 'Städel Museum', type: 'M' }]);

describe('resolveVenue', () => {
  it('builds a venue from the address block', () => {
    const { venue, warnings } = resolveVenue({
      address: { name: 'Städel Museum', street: 'Schaumainkai 63', zip: '60596', city: 'Frankfurt am Main', website: 'https://staedelmuseum.de' },
      titleVenueName: 'Städel',
      index,
      overrides: {},
    });
    expect(venue).toMatchObject({ id: 'stadel-museum', name: 'Städel Museum', type: 'M', zip: '60596' });
    expect(warnings).toEqual([]);
  });

  it('falls back to the title venue name and warns when type unknown', () => {
    const { venue, warnings } = resolveVenue({ titleVenueName: 'Zentralbibliothek', index, overrides: {} });
    expect(venue).toMatchObject({ id: 'zentralbibliothek', type: 'A' });
    expect(warnings[0]).toContain('Typ unbekannt');
  });

  it('applies overrides and aliases', () => {
    const { venue, warnings } = resolveVenue({
      titleVenueName: 'Ausstellungsraum Becker',
      index,
      overrides: {
        aliases: { 'ausstellungsraum-becker': 'becker' },
        venues: { becker: { name: 'Ausstellungsraum Becker', type: 'A', lat: 50.1, lng: 8.7 } },
      },
    });
    expect(venue).toMatchObject({ id: 'becker', type: 'A', lat: 50.1, lng: 8.7 });
    expect(warnings).toEqual([]);
  });
});

describe('mergeVenue', () => {
  it('keeps existing values and fills gaps', () => {
    expect(mergeVenue({ id: 'x', name: 'X', type: 'G' }, { id: 'x', name: 'X 2', type: 'G', street: 'S 1' }))
      .toEqual({ id: 'x', name: 'X', type: 'G', street: 'S 1' });
  });
});
