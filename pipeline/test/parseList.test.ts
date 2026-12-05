import { describe, it, expect } from 'vitest';
import { parseList, listPageUrl, KF_BASE } from '../src/parseList';

const PAGE_URL = `${KF_BASE}/Kunst/7/1277/0/0/1159.aspx`;
const HTML = `<html><body><ul class="TL_ul">
<li>
  <div class="floatLeft imgContainer"><a href="https://www.journal-kalender.de/">x</a></div>
  <div class="floatLeft textContainer">
    <div class="title">Veranstaltungskalender</div>
    <div class="teaserText"><p>Für die Suche nach Veranstaltungen …</p></div>
    <a class="moreLink" href="https://www.journal-kalender.de/">mehr</a>
  </div>
</li>
<li>
  <div class="floatLeft imgContainer">
    <a href="../../../../../../../../Handler/ImageHandler.ashx?ImageID=4309&amp;MG=True">
      <img src="../../../../../../../../Handler/ImageHandler.ashx?ImageID=4309&amp;MG=True&amp;Width=80&amp;Height=56" /></a>
  </div>
  <div class="floatLeft textContainer">
    <div class="title">
      "Grande Finale" vom 18. November bis 6. Dezember 2026 vom Frankfurter Künstler&shy;club im Nebbienschen Gartenhaus
    </div>
    <div class="teaserText"><p>Werke von Mitgliedern des Frankfurter Künstlerclubs</p></div>
    <a class="moreLink" href="../../../../../22GrandeFinale22/7/1277/100371/mod291-details1/1159.aspx">mehr</a>
  </div>
</li>
</ul></body></html>`;

describe('parseList', () => {
  it('extracts detail entries and skips external links', () => {
    expect(parseList(HTML, PAGE_URL)).toEqual([{
      sourceId: '100371',
      rawTitle: '"Grande Finale" vom 18. November bis 6. Dezember 2026 vom Frankfurter Künstlerclub im Nebbienschen Gartenhaus',
      teaser: 'Werke von Mitgliedern des Frankfurter Künstlerclubs',
      detailUrl: 'https://www.kultur-frankfurt.de/portal/de/startseite/22GrandeFinale22/7/1277/100371/mod291-details1/1159.aspx',
      imageId: '4309',
    }]);
  });
});

describe('parseList on later pages', () => {
  it('accepts detail links with page prefix', () => {
    const html = `<ul class="TL_ul"><li><div class="textContainer"><div class="title">"X" vom 1. bis 2. Dezember 2026 im Y</div>
      <a class="moreLink" href="../../../../../22X22/7/1277/97405/mod291-seite2-details1/1159.aspx">mehr</a></div></li></ul>`;
    const items = parseList(html, `${KF_BASE}/Kunst/7/1277/0/mod291-seite2/1159.aspx`);
    expect(items.map((i) => i.sourceId)).toEqual(['97405']);
    expect(items[0].imageId).toBeUndefined();
  });
});

describe('listPageUrl', () => {
  it('builds page urls', () => {
    expect(listPageUrl(1)).toBe(`${KF_BASE}/Kunst/7/1277/0/0/1159.aspx`);
    expect(listPageUrl(3)).toBe(`${KF_BASE}/Kunst/7/1277/0/mod291-seite3/1159.aspx`);
  });
});
