export type Fetch = (url: string) => Promise<Response>;
export type BaseFetch = (url: string, init?: RequestInit) => Promise<Response>;

export const USER_AGENT = 'Ausstellungsradar-Pipeline/1.0 (+https://ausstellungsradar.de)';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sequenzieller Fetcher: min. `delayMs` zwischen Requests, 3 Versuche bei Netz-/5xx-Fehlern. */
export function createPoliteFetcher(delayMs: number, baseFetch: BaseFetch = fetch, retryDelayMs = 2000): Fetch {
  let next = 0;
  return async (url) => {
    let lastError: unknown;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const wait = next - Date.now();
      if (wait > 0) await sleep(wait);
      next = Date.now() + delayMs;
      try {
        const res = await baseFetch(url, { headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'de' } });
        if (res.ok) return res;
        lastError = new Error(`HTTP ${res.status} für ${url}`);
        if (res.status < 500) break;
      } catch (e) {
        lastError = e;
      }
      await sleep(retryDelayMs * attempt);
    }
    throw lastError;
  };
}
