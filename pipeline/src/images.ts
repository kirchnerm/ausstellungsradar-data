import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { access, mkdir, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { Fetch } from './http';
import type { ImageSource } from './types';

const exists = (p: string) => access(p).then(() => true, () => false);

/** Bild aus dem Bildhandler von kultur-frankfurt.de. */
export const kfImage = (imageId: string, credit?: string): ImageSource =>
  ({ url: `https://www.kultur-frankfurt.de/Handler/ImageHandler.ashx?ImageID=${imageId}&MG=True`, key: imageId, credit });

/** Bild unter beliebiger Adresse; ändert sich die Adresse, entsteht eine neue Datei. */
export const urlImage = (url: string, credit?: string): ImageSource =>
  ({ url, key: createHash('sha1').update(url).digest('hex').slice(0, 10), credit });

export async function ensureImages(exhibitionId: string, src: ImageSource, siteDir: string, fetchFn: Fetch) {
  const thumb = `images/${exhibitionId}-${src.key}-thumb.jpg`;
  const full = `images/${exhibitionId}-${src.key}-full.jpg`;
  if ((await exists(join(siteDir, thumb))) && (await exists(join(siteDir, full)))) return { thumb, full };

  await mkdir(join(siteDir, 'images'), { recursive: true });
  const buf = Buffer.from(await (await fetchFn(src.url)).arrayBuffer());
  await sharp(buf).rotate()
    .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 80, mozjpeg: true }).toFile(join(siteDir, full));
  await sharp(buf).rotate()
    .resize({ width: 400, height: 300, fit: 'cover' })
    .jpeg({ quality: 75, mozjpeg: true }).toFile(join(siteDir, thumb));
  return { thumb, full };
}

export async function pruneImages(siteDir: string, keep: Set<string>): Promise<number> {
  const dir = join(siteDir, 'images');
  const files = await readdir(dir).catch(() => [] as string[]);
  let removed = 0;
  for (const f of files) {
    if (!keep.has(`images/${f}`)) { await unlink(join(dir, f)); removed++; }
  }
  return removed;
}
