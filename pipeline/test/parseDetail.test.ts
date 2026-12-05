import { describe, it, expect } from 'vitest';
import { parseDetail } from '../src/parseDetail';

const WITH_ADDRESS = `<div id="HauptInhalt">
<div class="BilderstreckeItem" id="Bilderstrecke_Item_4309"><img src="x" /></div>
<div id="dv_imgCopyright4309" class="invisible">
    E.-D. Haberland
</div>
<div id="ctl00_phMainContainer_ctl00_ctl00_ctl00_ctl00_rptContent_ctl01_ctl00_pnlTextContainer">
  <p>
    <p>Werke von Mitgliedern des Frankfurter K&uuml;nstlerclubs</p>
    <p>&Ouml;ffnungszeiten: Mi-So von 12 - 17 Uhr</p>
    <p>&nbsp;</p>
  </p>
</div>
<div class="AD_addressContainer">
  <div class="AD_column">Frankfurter Künstlerclub e.V.</div>
  <div class="AD_column">Bockenheimer Anlage 5</div>
  <div class="AD_column">60322 Frankfurt am Main</div>
  <div class="AD_column">Telefon +49 (0) 69 281794<br/></div>
  <div class="AD_columnWS bigBtn"><a href='https://www.frankfurter-kuenstlerclub.de/' target='_blank'>Zur Webseite</a></div>
</div>
</div>`;

describe('parseDetail', () => {
  it('extracts paragraphs, address, image and credit', () => {
    expect(parseDetail(WITH_ADDRESS)).toEqual({
      paragraphs: ['Werke von Mitgliedern des Frankfurter Künstlerclubs', 'Öffnungszeiten: Mi-So von 12 - 17 Uhr'],
      address: {
        name: 'Frankfurter Künstlerclub e.V.',
        street: 'Bockenheimer Anlage 5',
        zip: '60322',
        city: 'Frankfurt am Main',
        phone: '+49 (0) 69 281794',
        website: 'https://www.frankfurter-kuenstlerclub.de/',
      },
      imageId: '4309',
      imageCredit: 'E.-D. Haberland',
    });
  });

  it('returns no address when the block is missing', () => {
    const d = parseDetail('<div id="x_pnlTextContainer"><p>Nur Text</p></div>');
    expect(d.address).toBeUndefined();
    expect(d.paragraphs).toEqual(['Nur Text']);
    expect(d.imageId).toBeUndefined();
  });
});
