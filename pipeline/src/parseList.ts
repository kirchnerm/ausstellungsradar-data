import * as cheerio from 'cheerio';
import { clean } from './text';
import type { ListItem } from './types';

export const KF_BASE = 'https://www.kultur-frankfurt.de/portal/de/startseite';

export const listPageUrl = (n: number): string =>
  n === 1 ? `${KF_BASE}/Kunst/7/1277/0/0/1159.aspx` : `${KF_BASE}/Kunst/7/1277/0/mod291-seite${n}/1159.aspx`;

export function parseList(html: string, pageUrl: string): ListItem[] {
  const $ = cheerio.load(html);
  const items: ListItem[] = [];
  $('ul.TL_ul > li').each((_, li) => {
    const el = $(li);
    const href = el.find('a.moreLink').attr('href');
    if (!href) return;
    const detailUrl = new URL(href, pageUrl).href;
    const id = detailUrl.match(/\/(\d+)\/mod291-(?:seite\d+-)?details/)?.[1];
    if (!id) return;
    const imgSrc = el.find('.imgContainer img').attr('src');
    const imageId = imgSrc ? new URL(imgSrc, pageUrl).searchParams.get('ImageID') ?? undefined : undefined;
    items.push({
      sourceId: id,
      rawTitle: clean(el.find('.textContainer .title').text()),
      teaser: clean(el.find('.textContainer .teaserText').text()),
      detailUrl,
      imageId,
    });
  });
  return items;
}
