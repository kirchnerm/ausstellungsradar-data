import { describe, it, expect } from 'vitest';
import { createPoliteFetcher, USER_AGENT } from '../src/http';

describe('createPoliteFetcher', () => {
  it('sends user agent and waits between requests', async () => {
    const calls: { url: string; ua: string | null; at: number }[] = [];
    const fake = (async (url: string, init?: RequestInit) => {
      const at = Date.now();
      calls.push({ url, ua: new Headers(init?.headers).get('User-Agent'), at });
      return new Response('ok');
    }) as typeof fetch;
    const f = createPoliteFetcher(50, fake, 1);
    await f('a'); await f('b');
    expect(calls[0].ua).toBe(USER_AGENT);
    expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(45);
  });

  it('retries on 5xx and gives up on 4xx', async () => {
    let n = 0;
    const flaky = (async () => (++n < 3 ? new Response('', { status: 503 }) : new Response('ok'))) as typeof fetch;
    expect(await (await createPoliteFetcher(0, flaky, 1)('x')).text()).toBe('ok');

    let m = 0;
    const notFound = (async () => { m++; return new Response('', { status: 404 }); }) as typeof fetch;
    await expect(createPoliteFetcher(0, notFound, 1)('x')).rejects.toThrow('HTTP 404');
    expect(m).toBe(1);
  });
});
