import { conceptView, createSceneRenderer, sceneView, type RenderOptions } from '../../libs/renderer/index.ts';
import { approval, scene, syntheticImages } from '../../libs/testing/index.ts';

const images = syntheticImages();
const { conceptId, source, grid } = approval;
const painting = images.get(conceptId)!;
// This painting disagrees with the approved layout. Retain both painted rows.
for (let y = 30; y < 150; y++) {
  for (let x = 60; x < 260; x++) {
    const d = Math.hypot((x - 60) % 40 - 20, (y - 30) % 60 - 30);
    painting.set(d < 10 ? [244, 169, 76, 255] : [34, 23, 54, 255], (y * source.width + x) * 4);
  }
}
const original = conceptView(conceptId, source);
const canvas = document.querySelector('canvas')!;
const range = document.querySelector('input')!;
const output = document.querySelector('output')!;
const buttons = document.querySelectorAll('button');
const renderer = await createSceneRenderer(canvas);

function show(name: string) {
  const doc = scene(true);
  const layout = doc.layouts.landscape;
  if (name === 'Hide pair') layout.placements.pair!.visible = false;
  if (name === 'Transform') {
    layout.safeArea = { x: 10, y: 5, width: 300, height: 170 };
    Object.assign(layout.placements.pair!, {
      position: { x: 120, y: 10 }, rotation: Math.PI / 2, scaleX: 2, scaleY: 0.5,
    });
    layout.placements.left!.position = { x: 12, y: 30 };
  }
  if (name === 'Taller lantern') {
    const left = doc.hierarchy.elements.find(e => e.kind === 'prop' && e.id === 'left')!;
    const variant = doc.variants.find(v => v.id === 'left-1')!;
    function stretch(id: string) {
      const data = images.get(id)!;
      const taller = new Uint8Array(40 * 100 * 4);
      for (let y = 0; y < 100; y++) {
        const start = Math.floor(y * 0.8) * 160;
        taller.set(data.subarray(start, start + 160), y * 160);
      }
      images.set(id + '-tall', taller);
      return id + '-tall';
    }
    const id = stretch(variant.id);
    doc.variants.push({
      ...variant, id, pivot: { x: 20, y: 100 },
      crop: {
        source, region: { x: 6, y: 64, width: 40, height: 100 }, output: { width: 40, height: 100 },
      },
      effects: { glow: stretch(variant.effects!.glow), shadow: stretch(variant.effects!.shadow) },
    });
    if (left.kind === 'prop') left.variantId = id;
  }
  const options: RenderOptions = {};
  if (name === 'Crop') options.crop = grid.opening;
  if (name === 'Compare') options.compare = { before: original, split: range.valueAsNumber / 100 };
  range.hidden = !options.compare;
  const view = name === 'Painting' ? original : name === 'Exact reels' ? conceptView(conceptId, source, grid)
    : sceneView(doc, name === 'Isolate' ? 'left' : undefined);
  if (name === 'Resampled') {
    // Synthetic evaluated input: an 80 × 160 texture occupies the same 40 × 80 world rectangle.
    const art = view.sprites.find(s => s.elementId === 'left-art')!;
    const bytes = images.get(art.imageId)!;
    const doubled = new Uint8Array(80 * 160 * 4);
    for (let y = 0; y < 160; y++) {
      for (let x = 0; x < 80; x++) {
        const i = (Math.floor(y / 2) * 40 + Math.floor(x / 2)) * 4;
        doubled.set(bytes.subarray(i, i + 4), (y * 80 + x) * 4);
      }
    }
    art.imageId = 'double-density';
    images.set(art.imageId, doubled);
    art.size = { width: 80, height: 160 };
    art.transform = { a: 0.5, b: 0, c: 0, d: 0.5, tx: 6, ty: 84 };
  }
  const { reels, hitTest } = renderer.render(view, images, options);
  const measurements = reels?.children.map(cell => {
    const { x, y, width, height } = cell.getBounds();
    return [cell.label, x, y, width, height].join(' ');
  });
  document.querySelector('pre')!.textContent = measurements ? [reels!.label, ...measurements].join('\n') : '';
  canvas.style.width = canvas.width * 3 + 'px';
  output.value = '';
  canvas.onclick = event => {
    const rect = canvas.getBoundingClientRect();
    const path = hitTest({
      x: (event.clientX - rect.left) * canvas.width / rect.width,
      y: (event.clientY - rect.top) * canvas.height / rect.height,
    });
    output.value = path.join(' / ') || 'No layer';
  };
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.textContent === name));
}

for (const button of buttons) button.onclick = () => show(button.textContent!);
range.oninput = () => show('Compare');
show('Scene');
