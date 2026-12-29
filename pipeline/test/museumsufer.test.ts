import { describe, it, expect } from 'vitest';
import { muHours, parseMuDetail, parseMuList } from '../src/museumsufer';
import { parseOpeningHours } from '../src/hours';

const LIST_URL = 'https://www.museumsufer.de/de/ausstellungen-und-veranstaltungen/aktuelle-ausstellungen/';
const LIST = `<html><body>
<a href="/de/museen/staedel-museum/"><div class="teaserBox"><h2 class="teaserHeadline">Städel Museum</h2></div></a>
<a href="/de/ausstellungen-und-veranstaltungen/ausstellungen/tierstimmen/"><div class="teaserBox">
  <h2 class="mb-auto teaserHeadline">Tierstimmen</h2><p class="teaserText">13. September 2026 - 14. Februar 2027<br />Museum Sinclair-Haus Bad Homburg</p></div></a>
<a href="/de/ausstellungen-und-veranstaltungen/ausstellungen/tierstimmen/"><div class="teaserBox"><h2>Tierstimmen</h2></div></a>
<a href="/de/ausstellungen-und-veranstaltungen/ausstellungen/schatten/">ohne Kachel</a>
<a href="/de/ausstellungen-und-veranstaltungen/vorschau-ausstellungen/"><div class="teaserBox"><h2>Vorschau</h2></div></a>
</body></html>`;

const detail = (head: string, address: string) => `<html><body><main>
<div class="imageContainer">
  <div class="imgDesc"><p>Ylla, Kamel, 1936 © Pryor Dodge, Foto: Ylla</p></div>
  <a href="/media/titleimage/ylla_camel.jpg" data-toggle="lightbox"><img src="/media/ylla_camel.jpg" class="baImg"></a>
</div>
<div class="bildArtikelTextContainer">${head}</div>
<div id="pageContent"><div class="textPanel"><p>Ein Wal singt durch die Weite des Ozeans.&nbsp;</p>
<p></p><p>Schon immer lauschen Menschen den Stimmen anderer Tiere.</p></div>
<p class="muDetailLink"><a href="https://www.museum-sinclair-haus.de/" class="externelLink">www.museum-sinclair-haus.de</a></p>
<div class="muInfoContainer"><address>${address}</address></div></div>
<div class="readMoreContainer"><a href="/de/ausstellungen-und-veranstaltungen/ausstellungen/andere/"><div class="teaserBox">
  <h2 class="teaserHeadline">Andere</h2><p class="teaserText">1. Januar 2020 - 2. Januar 2020<br />Anderswo</p></div></a></div>
</main></body></html>`;

const ADDRESS = `<div class="muMarker"><span>29</span></div>
  <a hreF="https://www.google.de/maps?q=L%C3%B6wengasse+15" class="externelLink">Standort in Google Maps anzeigen</a><br /><br />
  Museum Sinclair-Haus Bad Homburg<br>
  Löwengasse 15<br />
Eingang Dorotheenstraße<br />
61348 Bad Homburg<br>
  <br>
  <a href="tel:+49 (0)6172 5950 500">+49 (0)6172 5950 500</a><br>
  <a href="/cdn-cgi/l/email-protection#94">[email&#160;protected]</a><br>
  <a href="https://www.museum-sinclair-haus.de/" class="margRight15 externelLink">www.museum-sinclair-haus.de</a><br />
  <br>
  Bus: 1-5, 7, 11, 12 (Kurhaus)<br />
  <span class="weekDay">DI-FR</span><span class="hour"> 14-19 Uhr</span><br><span class="weekDay">SA, SO und Feiertage</span><span class="hour"> 10-18 Uhr</span><br>Zwischen den Sonderausstellungen ist das Haus geschlossen.<br>`;

describe('parseMuList', () => {
  it('collects exhibition tiles once and ignores other links', () => {
    expect(parseMuList(LIST, LIST_URL)).toEqual([
      { slug: 'tierstimmen', detailUrl: 'https://www.museumsufer.de/de/ausstellungen-und-veranstaltungen/ausstellungen/tierstimmen/' },
    ]);
  });
});

describe('parseMuDetail', () => {
  const url = 'https://www.museumsufer.de/de/ausstellungen-und-veranstaltungen/ausstellungen/tierstimmen/';

  it('reads title, dates, text, image, address and hours', () => {
    const head = '<h1 class="h2">Tierstimmen</h1><div class="teaserText"><p>13. September 2026 - 14. Februar 2027<br />Museum Sinclair-Haus Bad Homburg</p></div>';
    expect(parseMuDetail(detail(head, ADDRESS), url)).toEqual({
      title: 'Tierstimmen',
      start: '2026-09-13',
      end: '2027-02-14',
      paragraphs: ['Ein Wal singt durch die Weite des Ozeans.', 'Schon immer lauschen Menschen den Stimmen anderer Tiere.'],
      address: {
        name: 'Museum Sinclair-Haus Bad Homburg', street: 'Löwengasse 15', zip: '61348', city: 'Bad Homburg',
        phone: '+49 (0)6172 5950 500', website: 'https://www.museum-sinclair-haus.de/',
      },
      imageUrl: 'https://www.museumsufer.de/media/titleimage/ylla_camel.jpg',
      imageCredit: 'Ylla, Kamel, 1936 © Pryor Dodge, Foto: Ylla',
      hours: 'Tu-Fr 14:00-19:00; Sa,Su,PH 10:00-18:00',
    });
  });

  it('accepts a start without year and a header without markup', () => {
    const head = '<h1 class="h2">DAM Preis 2027</h1><div class="teaserText">30. Januar - 2. Mai 2027\nDeutsches Architekturmuseum</div>';
    expect(parseMuDetail(detail(head, ADDRESS), url)).toMatchObject({ start: '2027-01-30', end: '2027-05-02' });
  });

  it('picks the line with the house number as street and names Frankfurt in full', () => {
    const address = `<a href="https://www.google.de/maps?q=x" class="externelLink">Standort</a><br /><br />
      Klingspor Museum –\nOffenbach am Main<br>Steinernes Haus am Römerberg<br />Alte Brücke 2 / Maininsel<br />60594 Frankfurt<br>`;
    const head = '<h1>X</h1><div class="teaserText"><p>1. Mai 2027 - 2. Mai 2027</p></div>';
    expect(parseMuDetail(detail(head, address), url)?.address).toEqual({
      name: 'Klingspor Museum – Offenbach am Main', street: 'Alte Brücke 2', zip: '60594', city: 'Frankfurt am Main', phone: undefined, website: undefined,
    });
  });

  it('returns null without an end date', () => {
    const open = '<h1 class="h2">Mein Geld &amp; Ich</h1><div class="teaserText"><p>Ab 29. Oktober 2025<br />Geldmuseum</p></div>';
    const vague = '<h1 class="h2">AM WENDEPUNKT</h1><div class="teaserText"><p>12. Juni 2026 - Anfang 2027<br />Ledermuseum</p></div>';
    expect(parseMuDetail(detail(open, ADDRESS), url)).toBeNull();
    expect(parseMuDetail(detail(vague, ADDRESS), url)).toBeNull();
  });
});

describe('muHours', () => {
  it('lets a later row extend single days', () => {
    const raw = muHours([['DI-SO', '10-19 Uhr'], ['MI-DO', '10-22 Uhr']]);
    expect(raw).toBe('Tu-Su 10:00-19:00; We-Th 10:00-22:00');
    const week = parseOpeningHours(raw!);
    expect(week?.[0]).toEqual([]);
    expect(week?.[2]).toEqual([['10:00', '22:00']]);
    expect(week?.[6]).toEqual([['10:00', '19:00']]);
  });

  it('handles lists, wrap-around ranges, holidays and minutes', () => {
    expect(muHours([['DI, MI, FR-SO', '10-18 Uhr'], ['DO', '10-21 Uhr']])).toBe('Tu,We,Fr-Su 10:00-18:00; Th 10:00-21:00');
    expect(muHours([['FR-MI, Feiertage', '10-18 Uhr'], ['DO', '10-21 Uhr']])).toBe('Fr-We,PH 10:00-18:00; Th 10:00-21:00');
    expect(muHours([['SO-FR, Feiertage', '9:30-16:30 Uhr']])).toBe('Su-Fr,PH 09:30-16:30');
    expect(parseOpeningHours('Su-Fr,PH 09:30-16:30')?.[5]).toEqual([]);
  });

  it('gives up when the rows are not unambiguous', () => {
    // zwei Häuser mit eigenen Zeiten
    expect(muHours([['MI-SO', '10-18 Uhr'], ['MI', '10-20 Uhr'], ['MI-SO', '11-18 Uhr']])).toBeUndefined();
    expect(muHours([['MO-SO', '11-18 Uhr'], ['MO-FR', '9-17 Uhr']])).toBeUndefined();
    // Zusatz hinter der Zeit, unbekannte Tagesangabe, keine Zeilen
    expect(muHours([['DI-SO', '11-18 Uhr'], ['DO', '11-21 Uhr (Neubau)']])).toBeUndefined();
    expect(muHours([['täglich', '10-18 Uhr']])).toBeUndefined();
    expect(muHours([])).toBeUndefined();
  });
});
