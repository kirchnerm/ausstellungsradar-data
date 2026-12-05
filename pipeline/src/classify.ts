import { normName } from './text';
import type { CategoryLink, VenueType } from './types';

const GENERIC_HOSTS = new Set(['instagram.com', 'facebook.com', 'linktr.ee']);
const GALLERY_RE = /galerie|gallery|fine art/i;

export function urlKeys(u: string): { host: string; full: string } | null {
  try {
    const x = new URL(u.trim());
    const host = x.hostname.toLowerCase().replace(/^www\./, '');
    return { host, full: host + x.pathname.replace(/\/+$/, '').toLowerCase() };
  } catch {
    return null;
  }
}

export class CategoryIndex {
  private byFull = new Map<string, VenueType>();
  private byHost = new Map<string, VenueType | null>(); // null = mehrdeutig
  private byName = new Map<string, VenueType>();

  constructor(links: CategoryLink[]) {
    for (const l of links) {
      const k = urlKeys(l.url);
      if (k) {
        this.byFull.set(k.full, l.type);
        if (!GENERIC_HOSTS.has(k.host)) {
          const prev = this.byHost.get(k.host);
          this.byHost.set(k.host, prev === undefined || prev === l.type ? l.type : null);
        }
      }
      this.byName.set(normName(l.name), l.type);
    }
  }

  lookup(name: string, website?: string): VenueType | undefined {
    const k = website ? urlKeys(website) : null;
    if (k) {
      const full = this.byFull.get(k.full);
      if (full) return full;
      const host = this.byHost.get(k.host);
      if (host) return host;
    }
    return this.byName.get(normName(name));
  }
}

export function classify(name: string, website: string | undefined, index: CategoryIndex): VenueType | undefined {
  return index.lookup(name, website) ?? (GALLERY_RE.test(name) ? 'G' : undefined);
}
