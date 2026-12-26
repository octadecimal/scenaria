// Turns a concept, each layer's coverage and a method's fills into the layers'
// pictures, keeping the concept's own pixels wherever the concept shows them.
// README.md states the compositing rules.
import type { Dimensions } from '../contracts/index.ts';

// Row-major 8-bit pixels. The channel count follows from the length: 1 for
// coverage, 3 (RGB) or 4 (straight RGBA) for colors.
export type Picture = Dimensions & { pixels: Uint8Array };

export type LayersInput = {
  // Sets the size of the result. Its alpha, if any, is ignored.
  concept: Picture;
  // How opaque the Foreground is at each pixel: 0 clear, 255 solid.
  foreground: Picture;
  // The method's opaque picture of the scenery behind everything.
  background: Picture;
  // Present when the method separates the frame. `fill` colors the frame where
  // the Foreground hides it.
  frame?: { coverage: Picture; fill: Picture } | undefined;
  // Coverage of the panel, present when the method separates it.
  panel?: Picture | undefined;
  // The method's panel with no painted symbols. Without it, the reel area takes
  // one plain color from the concept. To keep scenery there, pass it here.
  panelFill?: Picture | undefined;
  // 255 where symbols may show, 0 where they may not, soft only at the edge.
  reelMask: Picture;
};

export type Measures = {
  // How the layers, drawn at rest, differ from the concept where the reel mask
  // is 0, as the largest difference of any channel.
  atRest: {
    // Share of those pixels that differ by more than 10 levels.
    over10: number;
    // Pixels off by more than 1 level because no color of a soft edge can reach
    // the concept over the fill behind it.
    clamped: number;
    // Pixels off by more than 1 level for any other reason.
    faults: number;
  };
  transparentBackground: number;
  // Pixels with Frame coverage where the reel mask is 255.
  frameInReelArea: number;
};

export type Layers = {
  size: Dimensions;
  // Straight RGBA at the concept's size. Draw background, panel, the symbols,
  // frame, then foreground.
  background: Uint8Array;
  panel?: Uint8Array;
  frame?: Uint8Array;
  foreground: Uint8Array;
  measures: Measures;
};

// A resize can round 255 down to 254.
const full = (value: number) => value >= 254 ? 255 : value;

function channelsOf({ width, height, pixels }: Picture, name: string, allowed: readonly number[]) {
  const channels = pixels.length / (width * height);
  if (!allowed.includes(channels)) throw new RangeError(`The ${name} picture has the wrong length for its size`);
  return channels;
}

// The two source samples beside each output pixel center. The second one's
// integer weight is out of twice the output length, so rounding never depends on
// float error.
function axis(from: number, to: number) {
  const low = new Int32Array(to), high = new Int32Array(to), weight = new Int32Array(to);
  for (let i = 0; i < to; i++) {
    const at = Math.min((from - 1) * 2 * to, Math.max(0, (2 * i + 1) * from - to));
    low[i] = Math.floor(at / (2 * to));
    high[i] = Math.min(from - 1, low[i]! + 1);
    weight[i] = at - low[i]! * 2 * to;
  }
  return { low, high, weight };
}

// Bilinear at pixel centers, so a result never leaves the range of its source.
// RGB is weighted by alpha when the picture has it.
function scale(picture: Picture, size: Dimensions, channels: number): Uint8Array {
  const { width, height, pixels } = picture;
  if (width === size.width && height === size.height) return pixels;
  const out = new Uint8Array(size.width * size.height * channels);
  const columns = axis(width, size.width);
  const rows = axis(height, size.height);
  const acrossWhole = 2 * size.width, downWhole = 2 * size.height;
  for (let y = 0; y < size.height; y++) {
    const top = rows.low[y]! * width, bottom = rows.high[y]! * width, down = rows.weight[y]!;
    for (let x = 0; x < size.width; x++) {
      const left = columns.low[x]!, right = columns.high[x]!, across = columns.weight[x]!;
      const a = (top + left) * channels, b = (top + right) * channels;
      const c = (bottom + left) * channels, d = (bottom + right) * channels;
      let wa = (acrossWhole - across) * (downWhole - down), wb = across * (downWhole - down);
      let wc = (acrossWhole - across) * down, wd = across * down;
      let total = acrossWhole * downWhole;
      const o = (y * size.width + x) * channels;
      if (channels === 4) {
        wa *= pixels[a + 3]!; wb *= pixels[b + 3]!; wc *= pixels[c + 3]!; wd *= pixels[d + 3]!;
        const alpha = wa + wb + wc + wd;
        out[o + 3] = Math.round(alpha / total);
        total = alpha || 1;
      }
      for (let k = 0; k < Math.min(channels, 3); k++) {
        out[o + k] = Math.round((wa * pixels[a + k]! + wb * pixels[b + k]! + wc * pixels[c + k]! + wd * pixels[d + k]!) / total);
      }
    }
  }
  return out;
}

// The median color of the reel area's outermost solid pixels that no front
// layer covers, or of any reel area pixel when every one of those is covered.
function panelColor(size: Dimensions, concept: Uint8Array, channels: number, mask: Uint8Array, front: readonly Uint8Array[]) {
  const { width, height } = size;
  const edge = (p: number) => {
    const x = p % width, y = Math.floor(p / width);
    return x === 0 || y === 0 || x === width - 1 || y === height - 1
      || full(mask[p - 1]!) < 255 || full(mask[p + 1]!) < 255
      || full(mask[p - width]!) < 255 || full(mask[p + width]!) < 255;
  };
  const clear = (p: number) => front.every(coverage => !coverage[p]);
  for (const wanted of [
    (p: number) => full(mask[p]!) === 255 && clear(p) && edge(p),
    (p: number) => full(mask[p]!) === 255 && clear(p),
    (p: number) => mask[p]! > 0,
  ]) {
    const counts = [0, 1, 2].map(() => new Uint32Array(256));
    let total = 0;
    for (let p = 0; p < mask.length; p++) {
      if (!wanted(p)) continue;
      for (let c = 0; c < 3; c++) counts[c]![concept[p * channels + c]!]!++;
      total++;
    }
    if (!total) continue;
    return counts.map(histogram => {
      let seen = 0, value = 0;
      while ((seen += histogram[value]!) * 2 < total) value++;
      return value;
    });
  }
  return [0, 0, 0];
}

export function splitLayers(input: LayersInput): Layers {
  const size = { width: input.concept.width, height: input.concept.height };
  const count = size.width * size.height;
  const conceptChannels = channelsOf(input.concept, 'concept', [3, 4]);
  const concept = input.concept.pixels;
  const coverage = (picture: Picture, name: string) => {
    channelsOf(picture, name, [1]);
    return scale(picture, size, 1);
  };
  const color = (picture: Picture, name: string) => {
    const channels = channelsOf(picture, name, [3, 4]);
    return { pixels: scale(picture, size, channels), channels };
  };

  const mask = coverage(input.reelMask, 'reel mask');
  const background = color(input.background, 'background');
  const fill = input.panelFill && color(input.panelFill, 'panel fill');
  // Back to front. `fill` is the color a layer takes where one in front covers it.
  type Plane = { coverage: Uint8Array; fill: { pixels: Uint8Array; channels: number } | undefined; rgba: Uint8Array };
  const plane = (alpha: Uint8Array, behind: Plane['fill']): Plane =>
    ({ coverage: alpha, fill: behind, rgba: new Uint8Array(count * 4) });
  const panel = input.panel ? plane(coverage(input.panel, 'panel'), fill) : undefined;
  const frame = input.frame
    ? plane(coverage(input.frame.coverage, 'frame'), color(input.frame.fill, 'frame fill'))
    : undefined;
  const foreground = plane(coverage(input.foreground, 'foreground'), undefined);
  const plain = panelColor(size, concept, conceptChannels, mask,
    frame ? [foreground.coverage, frame.coverage] : [foreground.coverage]);

  const planes = [panel, frame, foreground].filter(p => p !== undefined);
  const backgroundRgba = new Uint8Array(count * 4);
  const alphas = new Float64Array(planes.length);
  // The layer the symbols stand on, by its place in `planes`.
  const behind = panel ? 0 : -1;
  const behindSymbols = panel ? panel.rgba : backgroundRgba;
  // In the reel area that layer turns into the panel.
  const takePanel = (i: number, p: number, reel: number) => {
    if (!reel) return;
    const t = reel / 255;
    for (let c = 0; c < 3; c++) {
      const painted = fill ? fill.pixels[p * fill.channels + c]! : plain[c]!;
      behindSymbols[i + c] = Math.round(painted * t + behindSymbols[i + c]! * (1 - t));
    }
    if (!panel) backgroundRgba[i + 3] = Math.round(255 * t + backgroundRgba[i + 3]! * (1 - t));
  };
  let outside = 0, over10 = 0, clamped = 0, faults = 0, transparentBackground = 0, frameInReelArea = 0;
  const drawn = [0, 0, 0];

  for (let p = 0; p < count; p++) {
    const i = p * 4;
    const reel = full(mask[p]!);
    // The frontmost layer covering the pixel. -1 is the background.
    let top = -1;
    for (let n = 0; n < planes.length; n++) {
      const layer = planes[n]!;
      let alpha = full(layer.coverage[p]!);
      if (layer === frame && reel === 255) alpha = 0;
      if (layer === panel) alpha = Math.max(alpha, reel);
      alphas[n] = alpha;
      if (alpha) top = n;
    }

    // The background takes its fill under anything, and the concept otherwise.
    const source = top >= 0 ? background : { pixels: concept, channels: conceptChannels };
    for (let c = 0; c < 3; c++) backgroundRgba[i + c] = source.pixels[p * source.channels + c]!;
    backgroundRgba[i + 3] = top >= 0 && background.channels === 4 ? full(background.pixels[p * 4 + 3]!) : 255;
    // Layers behind the front one take their fill.
    for (let n = 0; n < top; n++) {
      const layer = planes[n]!;
      if (!alphas[n]) continue;
      for (let c = 0; c < 3; c++) {
        layer.rgba[i + c] = layer.fill ? layer.fill.pixels[p * layer.fill.channels + c]! : plain[c]!;
      }
      layer.rgba[i + 3] = alphas[n]!;
    }
    // Where another layer is in front, the panel is in place before solving it.
    if (top !== behind) takePanel(i, p, reel);
    // Solve the front layer so the stack gives the concept's pixel.
    let unreachable = false;
    if (top >= 0) {
      const layer = planes[top]!;
      const alpha = alphas[top]! / 255;
      for (let c = 0; c < 3; c++) {
        let under = backgroundRgba[i + c]! * (backgroundRgba[i + 3]! / 255);
        for (let n = 0; n < top; n++) {
          const a = alphas[n]! / 255;
          under = planes[n]!.rgba[i + c]! * a + under * (1 - a);
        }
        const target = concept[p * conceptChannels + c]!;
        layer.rgba[i + c] = Math.min(255, Math.max(0, Math.round((target - under * (1 - alpha)) / alpha)));
        if (Math.round(255 * alpha + under * (1 - alpha)) < target - 1
          || Math.round(under * (1 - alpha)) > target + 1) unreachable = true;
      }
      layer.rgba[i + 3] = alphas[top]!;
    }

    if (top === behind) takePanel(i, p, reel);

    if (backgroundRgba[i + 3]! < 255) transparentBackground++;
    if (reel === 255 && frame && frame.rgba[i + 3]!) frameInReelArea++;
    if (reel) continue;

    // Draw the pixel as the app's composite does, and compare it.
    outside++;
    let covered = backgroundRgba[i + 3]! / 255;
    for (let c = 0; c < 3; c++) drawn[c] = backgroundRgba[i + c]! * covered;
    for (let n = 0; n < planes.length; n++) {
      const a = alphas[n]! / 255;
      if (!a) continue;
      for (let c = 0; c < 3; c++) drawn[c] = planes[n]!.rgba[i + c]! * a + drawn[c]! * (1 - a);
      covered = a + covered * (1 - a);
    }
    let difference = 0;
    for (let c = 0; c < 3; c++) {
      const value = covered ? Math.round(drawn[c]! / covered) : 0;
      difference = Math.max(difference, Math.abs(value - concept[p * conceptChannels + c]!));
    }
    if (difference > 10) over10++;
    if (difference > 1) {
      if (unreachable) clamped++;
      else faults++;
    }
  }

  return {
    size,
    background: backgroundRgba,
    ...(panel && { panel: panel.rgba }),
    ...(frame && { frame: frame.rgba }),
    foreground: foreground.rgba,
    measures: {
      atRest: { over10: outside ? over10 / outside : 0, clamped, faults },
      transparentBackground,
      frameInReelArea,
    },
  };
}
