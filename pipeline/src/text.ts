export const clean = (s: string): string =>
  s.replace(/­/g, '').replace(/\s+/g, ' ').trim();

export const normName = (s: string): string =>
  s
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export const slug = (s: string): string => normName(s).replace(/ /g, '-');
