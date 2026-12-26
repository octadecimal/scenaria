import { BufferImageSource, Container, Graphics, Matrix, Sprite, Texture, WebGLRenderer } from 'pixi.js';
import { contains, Region, type Dimensions, type Point } from '../contracts/index.ts';
import { clipCoverage, symbolImage } from '../scene/index.ts';
import { layerPath, type View } from './views.ts';

export { conceptView, sceneView, type View } from './views.ts';

export type RenderOptions = {
  crop?: Region;
  /** Show the previous view left of this fraction of the visible width. */
  compare?: { before: View; split: number };
};

type Images = ReadonlyMap<string, Uint8Array>;
type Hit = { sprite: Sprite; id: string; pixels: Uint8Array; cell: boolean; coverage?: ReturnType<typeof clipCoverage> };

function buildLayer(view: View, images: Images, texture: (bytes: Uint8Array, size: Dimensions) => Texture,
  symbols: Map<string, Uint8Array>) {
  const layer = new Container();
  const targets: Hit[] = [];
  let reels: Container | undefined;
  let coverage: Hit['coverage'];
  for (const item of view.sprites) {
    const { elementId, imageId, size, transform: m, clip } = item;
    const cell = item.kind === 'reels';
    if (cell && !reels) {
      const window = layer.addChild(new Container());
      if (clip) {
        coverage = clipCoverage(clip, images);
        // A gray picture masks by its red channel, which is the coverage it stores.
        const mask = clip.imageId === undefined ? new Graphics().rect(0, 0, clip.size.width, clip.size.height).fill(0xffffff)
          : new Sprite(texture(images.get(clip.imageId)!, clip.size));
        const { a, b, c, d, tx, ty } = clip.transform;
        mask.setFromMatrix(new Matrix(a, b, c, d, tx, ty));
        window.mask = layer.addChild(mask);
      }
      // Hide the baked-in symbols only for the exact concept overlay.
      if (view.cover) {
        const { x, y, width, height } = view.cover;
        window.addChild(new Graphics().rect(x, y, width, height).fill(0x221736));
      }
      reels = window.addChild(new Container({ label: view.reelName ?? elementId }));
    }
    if (cell && !symbols.has(imageId)) symbols.set(imageId, symbolImage(imageId).rgba);
    const pixels = (cell ? symbols : images).get(imageId);
    if (!pixels || pixels.length !== size.width * size.height * 4) {
      throw new RangeError('Missing or incorrectly sized RGBA image ' + imageId);
    }
    const parent = cell ? reels! : layer;
    const sprite = parent.addChild(new Sprite({ texture: texture(pixels, size), label: cell ? imageId : elementId }));
    sprite.setFromMatrix(new Matrix(m.a, m.b, m.c, m.d, m.tx, m.ty));
    sprite.alpha = item.opacity;
    sprite.tint = item.tint;
    targets.push({ sprite, id: elementId, pixels, cell, ...(cell && coverage && { coverage }) });
  }

  function hitTest(point: Point) {
    for (let i = targets.length - 1; i >= 0; i--) {
      const { sprite, id, pixels, cell, coverage } = targets[i]!;
      if (!sprite.alpha) continue;
      const { x, y } = sprite.toLocal(point);
      const { width, height } = sprite.texture;
      if (x < 0 || x >= width || y < 0 || y >= height) continue;
      if (coverage && !coverage(layer.toLocal(point))) continue;
      // A reel owns its full cell. Transparent artwork lets lower layers through.
      if (cell || pixels[4 * (Math.floor(y) * width + Math.floor(x)) + 3]) return layerPath(view, id);
    }
    return [];
  }
  return { layer, reels, hitTest };
}

// Pixi loses the WebGL context on destroy. Keep the reservation across module reloads.
const claimed = Symbol.for('scenaria.sceneRenderer.canvas');

/** Each initialization requires a fresh canvas, even after failure or destruction. */
export async function createSceneRenderer(canvas: HTMLCanvasElement) {
  if (claimed in canvas) throw new Error('Scene renderer requires a fresh canvas for each initialization');
  Object.defineProperty(canvas, claimed, { value: true });
  const renderer = new WebGLRenderer();
  await renderer.init({ canvas, backgroundAlpha: 0, antialias: false, resolution: 1 });
  const symbols = new Map<string, Uint8Array>();
  const textures = new Map<Uint8Array, Texture>();
  let stage = new Container();
  let destroyed = false;

  function render(view: View, images: Images, options: RenderOptions = {}) {
    if (destroyed) throw new Error('Scene renderer has been destroyed');
    const { compare } = options;
    const crop = Region.parse(options.crop ?? { x: 0, y: 0, ...view.size });
    if (!contains(view.size, crop) || (compare && !contains(compare.before.size, crop))) {
      throw new RangeError('Crop exceeds view');
    }
    if (compare && !(compare.split >= 0 && compare.split <= 1)) throw new RangeError('Invalid split');
    const used = new Set<Uint8Array>();
    function texture(bytes: Uint8Array, size: Dimensions) {
      used.add(bytes);
      const cached = textures.get(bytes);
      if (cached) {
        if (cached.width !== size.width || cached.height !== size.height) throw new RangeError('Image dimensions changed');
        return cached;
      }
      const source = new BufferImageSource({ ...size, resource: bytes, format: 'rgba8unorm', scaleMode: 'nearest' });
      const result = new Texture({ source });
      textures.set(bytes, result);
      return result;
    }

    const current = buildLayer(view, images, texture, symbols);
    const previous = compare && buildLayer(compare.before, images, texture, symbols);
    stage.destroy({ children: true });
    stage = new Container();
    const split = Math.round((compare?.split ?? 0) * crop.width);
    function attach(layer: Container, x: number, width: number) {
      stage.addChild(layer);
      layer.position.set(-crop.x, -crop.y);
      if (!width) layer.visible = false;
      else if (width < crop.width) {
        layer.mask = stage.addChild(new Graphics().rect(x, 0, width, crop.height).fill(0xffffff));
      }
    }
    if (previous) attach(previous.layer, 0, split);
    attach(current.layer, split, crop.width - split);
    if (canvas.width !== crop.width || canvas.height !== crop.height) renderer.resize(crop.width, crop.height);
    renderer.render(stage);
    for (const [bytes, cached] of textures) {
      if (used.has(bytes)) continue;
      cached.destroy(true);
      textures.delete(bytes);
    }
    return {
      reels: current.reels,
      hitTest(point: Point) {
        if (point.x < 0 || point.y < 0 || point.x >= crop.width || point.y >= crop.height) return [];
        // Invert the same pixel centre used by the rasterizer, even at integer pointer coordinates.
        const centre = { x: Math.floor(point.x) + 0.5, y: Math.floor(point.y) + 0.5 };
        return (previous && centre.x < split ? previous : current).hitTest(centre);
      },
    };
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    stage.destroy({ children: true });
    for (const texture of textures.values()) texture.destroy(true);
    textures.clear();
    renderer.destroy();
  }
  return { render, destroy };
}
