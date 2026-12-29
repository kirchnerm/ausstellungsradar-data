// Abrufe über einen echten Chromium (Playwright) für Seiten hinter Cloudflare, die Rechenzentrums-IPs eine
// Browser-Prüfung vorsetzen (kultur-frankfurt.de, museumsufer.de vom Server aus). Nur ein sichtbarer Browser
// (unter xvfb) besteht die Prüfung; Abrufe ohne Seite (context.request) blockt Cloudflare trotz Cookie.
// Deshalb: pro Host eine Seite, die die Prüfung einmal besteht, danach fetch() aus dieser Seite heraus.
// Eingeschaltet mit RADAR_BROWSER=1; playwright wird nur dann geladen.
import type { Browser, Page } from 'playwright';
import type { BaseFetch } from './http';

const CHALLENGE = /Just a moment|Nur einen Moment|cf-mitigated|challenge-platform/i;

export interface BrowserFetch {
  fetch: BaseFetch;
  close(): Promise<void>;
}

export async function createBrowserFetch(hosts: string[], fallback: BaseFetch = fetch): Promise<BrowserFetch> {
  const { chromium } = await import('playwright');
  let browser: Browser | null = null;
  const pages = new Map<string, Page>();

  async function pageFor(host: string): Promise<Page> {
    browser ??= await chromium.launch({ headless: false, args: ['--disable-blink-features=AutomationControlled'] });
    let page = pages.get(host);
    if (!page) {
      const ctx = await browser.newContext({ locale: 'de-DE', timezoneId: 'Europe/Berlin', viewport: { width: 1366, height: 860 } });
      page = await ctx.newPage();
      pages.set(host, page);
    }
    return page;
  }

  /** Seite aufrufen und warten, bis die Cloudflare-Prüfung durch ist. */
  async function pass(page: Page, url: string) {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    for (let i = 0; i < 30 && CHALLENGE.test(await page.title().catch(() => 'Just a moment')); i++) await page.waitForTimeout(1500);
  }

  async function inPage(page: Page, url: string) {
    return page.evaluate(async (u) => {
      const r = await fetch(u, { credentials: 'include' });
      const buf = new Uint8Array(await r.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return { status: r.status, headers: [...r.headers.entries()].filter(([k]) => k !== 'content-encoding' && k !== 'content-length'), body: btoa(bin) };
    }, url);
  }

  const browserFetch: BaseFetch = async (url, init) => {
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (!hosts.includes(host)) return fallback(url, init);
    const page = await pageFor(host);
    if (new URL(page.url()).hostname.replace(/^www\./, '') !== host) await pass(page, url);
    let res = await inPage(page, url);
    const challenged = (r: typeof res) => r.status === 403 && r.headers.some(([k, v]) => k === 'cf-mitigated' || (k === 'content-type' && v.includes('html')));
    if (challenged(res)) {
      await pass(page, url);
      res = await inPage(page, url);
    }
    return new Response(res.status === 204 || res.status === 304 ? null : Buffer.from(res.body, 'base64'), { status: res.status, headers: res.headers });
  };

  return {
    fetch: browserFetch,
    async close() { await browser?.close(); },
  };
}
