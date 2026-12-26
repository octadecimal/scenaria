import { flushSync } from 'react-dom';
import type { Control } from './controls.ts';
import type { Hands } from './player.ts';
import type { Sample } from './sample.ts';

// No real pointer has this ID, so a person's own moves never join the tour's drag.
const pointerId = 90210;

/** Works the sample's real controls. Its events are the page's own, so the browser marks them as untrusted. */
export function createHands({ stage, cursor, sample, reduced, acting }: {
  stage: () => HTMLElement; cursor: () => HTMLElement | null; sample: () => Sample; reduced: () => boolean;
  // The tour is still doing something by itself.
  acting: () => boolean;
}): Hands & { find: (control: Control) => HTMLElement | undefined; keepFocus: (act: () => void) => void } {
  let dragging: { control: HTMLElement; x: number; y: number; width: number; at: number } | undefined;
  const find = (control: Control) => [...stage().querySelectorAll<HTMLElement>(`[data-tour="${control}"]`)]
    .find(node => node.getClientRects().length > 0);
  function get(control: Control) {
    const node = find(control);
    if (!node) throw new Error('The tour can’t find ' + control);
    return node;
  }
  function show(x: number, y: number) {
    const node = cursor();
    if (!node || reduced()) return;
    node.hidden = false;
    node.style.transform = `translate(${x}px, ${y}px)`;
  }
  /** The tour's own actions must not take keyboard focus from the card. */
  function keepFocus(act: () => void) {
    const held = document.activeElement;
    const restore = () => {
      if (held instanceof HTMLElement && held.isConnected && document.activeElement !== held &&
        // A tour that has gone has no stage.
        stage()?.contains(document.activeElement)) held.focus({ preventScroll: true });
    };
    act();
    // At once, because a key pressed before the next timer would reach the editor.
    restore();
    // Again for focus that moves later, unless a person has pressed something since, or the tour stopped acting.
    let stepped = false;
    const step = (event: Event) => { stepped ||= event.isTrusted; };
    const kinds = ['pointerdown', 'click', 'keydown'];
    for (const kind of kinds) addEventListener(kind, step, true);
    setTimeout(() => {
      for (const kind of kinds) removeEventListener(kind, step, true);
      if (!stepped && acting()) restore();
    });
  }
  function send(control: HTMLElement, type: string, clientX: number, clientY: number) {
    control.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId, pointerType: 'mouse', isPrimary: true,
      button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1, clientX, clientY }));
  }
  const pointer = (type: string) => send(dragging!.control, type, dragging!.x + dragging!.at, dragging!.y);
  // The editor must have taken a press in before anything ends it, or it would stay held.
  const down = (act: () => void) => keepFocus(() => flushSync(act));
  /** Where an element of the scene sits on the canvas. */
  function spot(element: string) {
    const board = get('board').getBoundingClientRect();
    const { size, placements } = sample().controller.scene.layouts.landscape;
    const { position } = placements[element]!;
    return { x: board.left + position.x / size.width * board.width, y: board.top + position.y / size.height * board.height };
  }
  return {
    find, keepFocus,
    scene: () => sample().controller.scene,
    edits: () => sample().controller.edits,
    jobs: () => sample().snapshot().jobs,
    ready: () => sample().controller.ready && !!stage().querySelector('canvas'),
    usable: control => !!find(control) && !find(control)!.matches(':disabled'),
    pressed: control => find(control)?.getAttribute('aria-pressed') === 'true',
    value: control => (find(control) as HTMLTextAreaElement | undefined)?.value ?? '',
    reveal: control => { find(control)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); },
    point(control) {
      const node = get(control);
      node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const { left, top, width, height } = node.getBoundingClientRect();
      show(left + Math.min(width / 2, 110), top + height / 2);
    },
    press: () => { cursor()?.classList.add('press'); },
    click(control) {
      keepFocus(() => get(control).click());
      setTimeout(() => cursor()?.classList.remove('press'), 300);
    },
    aim(element) {
      get('board').scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const { x, y } = spot(element);
      show(x, y);
    },
    pick(element) {
      const board = get('board');
      const { x, y } = spot(element);
      down(() => send(board, 'pointerdown', x, y));
      send(board, 'pointerup', x, y);
      setTimeout(() => cursor()?.classList.remove('press'), 300);
    },
    write(control, text) {
      const field = get(control);
      // React ignores a value set through its own property, as it does for a repeated input.
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, text);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    },
    grab(control) {
      const node = get(control);
      const { left, top, width, height } = node.getBoundingClientRect();
      cursor()?.classList.add('dragging');
      // Both the divider and what can be dragged on the canvas move across the board.
      dragging = { control: node, x: left + width / 2, y: top + height / 2, width: get('board').clientWidth, at: 0 };
      down(() => pointer('pointerdown'));
    },
    drag(part) {
      dragging!.at = part * dragging!.width;
      pointer('pointermove');
      show(dragging!.x + dragging!.at, dragging!.y);
    },
    drop() {
      pointer('pointerup');
      dragging = undefined;
      cursor()?.classList.remove('dragging');
    },
    release() {
      if (dragging) pointer('pointercancel');
      dragging = undefined;
      const node = cursor();
      if (!node) return;
      node.hidden = true;
      node.classList.remove('press', 'dragging');
    },
  };
}
