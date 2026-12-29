import { describe, it, expect } from 'vitest';
import { mkdtemp, readdir, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { ensureImages, kfImage, pruneImages, urlImage } from '../src/images';

describe('ensureImages', () => {
  it('downloads once and writes thumb + full jpgs', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'radar-'));
    const png = await sharp({ create: { width: 1600, height: 900, channels: 3, background: '#c00' } }).png().toBuffer();
    let calls = 0;
    const fetchFn = async (url: string) => { calls++; expect(url).toContain('ImageID=4309'); return new Response(new Uint8Array(png)); };

    const files = await ensureImages('kf-1', kfImage('4309'), dir, fetchFn);
    expect(files).toEqual({ thumb: 'images/kf-1-4309-thumb.jpg', full: 'images/kf-1-4309-full.jpg' });
    expect(await sharp(join(dir, files.full)).metadata()).toMatchObject({ width: 1200, format: 'jpeg' });
    expect(await sharp(join(dir, files.thumb)).metadata()).toMatchObject({ width: 400, height: 300 });

    await ensureImages('kf-1', kfImage('4309'), dir, fetchFn);
    expect(calls).toBe(1);
  });
});

describe('urlImage', () => {
  it('derives a stable file key from the address', () => {
    const a = urlImage('https://example.org/a.jpg', 'Foto: X');
    expect(a).toEqual({ url: 'https://example.org/a.jpg', key: urlImage('https://example.org/a.jpg').key, credit: 'Foto: X' });
    expect(a.key).toMatch(/^[0-9a-f]{10}$/);
    expect(urlImage('https://example.org/b.jpg').key).not.toBe(a.key);
  });
});

describe('pruneImages', () => {
  it('removes files not in keep set', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'radar-'));
    await mkdir(join(dir, 'images'));
    await writeFile(join(dir, 'images', 'a.jpg'), '');
    await writeFile(join(dir, 'images', 'b.jpg'), '');
    expect(await pruneImages(dir, new Set(['images/a.jpg']))).toBe(1);
    expect(await readdir(join(dir, 'images'))).toEqual(['a.jpg']);
  });
});
