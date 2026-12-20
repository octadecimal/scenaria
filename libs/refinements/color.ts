import { z } from 'zod';
import { Id } from '../contracts/index.ts';

export const colorWorkflow = { id: 'guided-color', version: 'v1' };
export const ColorEdit = z.strictObject({ variantId: Id, hex: z.string().regex(/^#[0-9a-f]{6}$/) });

const colors = new Map(Object.entries({
  red: '#ff0000', crimson: '#dc143c', 'ruby red': '#e0115f', scarlet: '#ff2400',
  orange: '#ff8000', yellow: '#ffdc00', gold: '#ffd700', green: '#008c45',
  emerald: '#009b77', 'emerald green': '#009b77', teal: '#008080', cyan: '#00ffff',
  blue: '#0000ff', cobalt: '#0047ab', 'cobalt blue': '#0047ab', 'navy blue': '#000080',
  purple: '#800080', violet: '#8f00ff', magenta: '#ff00ff', pink: '#ff69b4',
  black: '#000000', white: '#ffffff', grey: '#808080', gray: '#808080',
}));

// Match the entire instruction. An unknown subject, extra design clause or
// second color must stay with the image workflow. Never interpolate a name
// into a regular expression.
export function colorTarget(prompt: string, name: string) {
  const normalize = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ');
  const instruction = normalize(prompt).replace(/^please /, '').replace(/[.!]$/, '')
    .replace(/, (?:keep|preserve) (?:the )?(?:shape|texture|silhouette|lighting|details)(?: and (?:texture|lighting|details))?$/, '');
  const match = instruction.match(/^(change the colou?r of|make|turn|paint|(?:re)?colou?r) (.+)$/);
  if (!match) return;
  const words = match[2]!.split(' ');
  const label = normalize(name);
  const names = new Set(['prop', 'object', 'item', 'element', 'asset', label, label.replace(/^(left|right) /, '')]);
  for (const length of [2, 1]) {
    const color = words.slice(-length).join(' ');
    const hex = /^#[0-9a-f]{6}$/.test(color) ? color : colors.get(color);
    if (!hex) continue;
    const prefix = words.slice(0, -length).join(' ');
    if (match[1]!.startsWith('change') && !prefix.endsWith(' to')) continue;
    const subject = prefix.replace(/ to$/, '');
    const noun = subject.replace(/^(?:the |this |my )?(?:(?:whole|entire|selected) )?/, '');
    if (/^(it|this)$/.test(subject) || (noun && names.has(noun))) return hex;
  }
}

// Straight sRGB. Map luminance through black, the target midtone and white.
// Keep coverage and the hidden RGB available to subsequent Keep strokes.
export function recolor(pixels: Uint8Array, hex: string) {
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  // Reserve contrast on both sides even for near-black or near-white paint.
  const offset = Math.max(0, 40 - Math.max(...rgb)) - Math.max(0, Math.min(...rgb) - 215);
  const target = rgb.map(value => value + offset);
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const y = .2126 * pixels[i]! + .7152 * pixels[i + 1]! + .0722 * pixels[i + 2]!;
    for (let channel = 0; channel < 3; channel++) {
      const mid = target[channel]!;
      pixels[i + channel] = Math.round(y <= 128 ? y * mid / 128 : mid + (y - 128) * (255 - mid) / 127);
    }
  }
}
