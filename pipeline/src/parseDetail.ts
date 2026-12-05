import * as cheerio from 'cheerio';
import { clean } from './text';
import type { Address, DetailData } from './types';

export function parseDetail(html: string): DetailData {
  const $ = cheerio.load(html);

  const paragraphs = $('[id$="_pnlTextContainer"] p')
    .map((_, p) => clean($(p).text()))
    .get()
    .filter((t) => t.length > 0);

  const cols = $('.AD_addressContainer .AD_column')
    .map((_, c) => clean($(c).text()))
    .get()
    .filter(Boolean);
  const website = $('.AD_addressContainer .AD_columnWS a').attr('href')?.trim();

  let address: Address | undefined;
  if (cols.length > 0) {
    const [name, ...rest] = cols;
    const zipLine = rest.find((l) => /^\d{5}\s/.test(l));
    const phoneLine = rest.find((l) => /^Telefon/i.test(l));
    const street = rest.find((l) => l !== zipLine && l !== phoneLine);
    address = {
      name,
      street,
      zip: zipLine?.slice(0, 5),
      city: zipLine?.slice(6).trim(),
      phone: phoneLine?.replace(/^Telefon\s*/i, ''),
      website,
    };
  }

  const imageId = $('.BilderstreckeItem').first().attr('id')?.match(/(\d+)$/)?.[1];
  const imageCredit = imageId ? clean($(`#dv_imgCopyright${imageId}`).text()) || undefined : undefined;

  return { paragraphs, address, imageId, imageCredit };
}
