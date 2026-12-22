import { copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

export const masters = new URL('../apps/editor/brand/', import.meta.url);
export const assets = new URL('../apps/editor/public/assets/', import.meta.url);
export const icons = [
  { name: 'scenerra-32.png', master: 'dusk-small.svg', size: 32 },
  { name: 'scenerra-apple-touch.png', master: 'dusk-bleed.svg', size: 180 },
  { name: 'scenerra-192.png', master: 'dusk.svg', size: 192 },
  { name: 'scenerra-512.png', master: 'dusk.svg', size: 512 },
  { name: 'scenerra-maskable.png', master: 'dusk-bleed.svg', size: 512 },
];

export function renderIcon({ master, size }) {
  return sharp(fileURLToPath(new URL(master, masters))).resize(size, size).png();
}

if (import.meta.main) {
  await copyFile(new URL('dusk-small.svg', masters), new URL('scenerra-icon.svg', assets));
  await Promise.all(icons.map(icon => renderIcon(icon).toFile(fileURLToPath(new URL(icon.name, assets)))));
}
