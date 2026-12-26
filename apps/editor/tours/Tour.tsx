import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Button } from '../../../libs/ui/index.tsx';
import { HomeLink } from '../BrandMark.tsx';
import type { Session } from '../home/http.ts';
import { createHands } from './hands.ts';
import { roomy, tooNarrow, watchOnly, type Listing } from './list.ts';
import { useMedia } from './Menu.tsx';
import { saffronPictures } from './pictures.ts';
import { createPlayer, type Step } from './player.ts';
import { redesignSteps } from './redesign-steps.ts';
import { redesignSample } from './redesign.ts';
import { SampleScene } from './Sample.tsx';
import { createSample, type Sample, type SampleInput } from './sample.ts';
import './tour.css';

type Pictures = SampleInput['pictures'];
/** What one tour brings: its sample, its steps, the opening card's pictures and the words at its end. */
type Script = {
  sample: (pictures: Pictures) => SampleInput; steps: readonly Step[];
  pair: { before: string; after: string; width: number; height: number };
  end: { title: string; body: string };
};
const scripts: Record<Listing['id'], Script> = {
  redesign: { sample: redesignSample, steps: redesignSteps,
    pair: { before: 'urn-1', after: 'comparison-2-flux-control-result', width: 218, height: 220 },
    end: { title: 'That’s a redesign', body: 'Select, describe, compare, apply. Your original stays saved if you change your mind.' } },
};

export async function openTour() {
  return { Tour, pictures: await saffronPictures() };
}

function Picture({ pixels, width, height }: { pixels: Uint8Array; width: number; height: number }) {
  return <canvas aria-hidden="true" width={width} height={height} ref={canvas => {
    canvas?.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
  }} />;
}

// Keys that only look around. Any other key in the editor takes over.
const looking = ['Tab', 'Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'PageUp', 'PageDown', 'F6'];
/** A person used the editor. The tour's own events aren't trusted, and its card and bar aren't the editor. */
function personal(event: Event) {
  const { target } = event;
  // A finger or pen that scrolls also starts with a press. Only a control that handles the touch itself takes over
  // at once. Anything else waits for the click that a tap ends with.
  if (event instanceof PointerEvent && event.type === 'pointerdown' && event.pointerType !== 'mouse') {
    let node = target instanceof Element ? target : null;
    while (node && getComputedStyle(node).touchAction !== 'none') node = node.parentElement;
    if (!node) return false;
  }
  if (!event.isTrusted || (target instanceof Element && target.closest('.tour-card, .tour-bar'))) return false;
  if (event instanceof KeyboardEvent) return !looking.includes(event.key);
  // A press on a scrollbar only scrolls.
  return !(event instanceof PointerEvent && event.type === 'pointerdown' && target instanceof HTMLElement && target.clientWidth > 0 &&
    (event.offsetX >= target.clientWidth + target.clientLeft || event.offsetY >= target.clientHeight + target.clientTop) &&
    (target.scrollHeight > target.clientHeight || target.scrollWidth > target.clientWidth));
}

/** Plays one tour over a sample of its own. Whatever was open stays hidden underneath until `exit`. */
function Tour({ listing, session, pictures, tours, exit }: {
  listing: Listing; session: Session; pictures: Pictures; exit: () => void;
  tours: (opened: () => void) => ReactNode;
}) {
  const { steps, pair, end, sample: input } = scripts[listing.id];
  const stage = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const current = useRef<Sample>(undefined);
  const [shown, show] = useState<{ sample: Sample; count: number }>();
  const [{ hands, player }] = useState(() => {
    const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hands = createHands({ stage: () => stage.current!, cursor: () => cursor.current, sample: () => current.current!, reduced });
    const player = createPlayer({ steps, hands, reduced, held: () => document.hidden || !matchMedia(roomy).matches,
      async restage() {
        // The first sample opens from an effect, where React can't render at once.
        await Promise.resolve();
        current.current?.close();
        const sample = createSample(input(pictures), {
          confirm: question => player.acting() || window.confirm(question),
          stepMs: () => player.state().busy ? 20 : 480,
        });
        current.current = sample;
        hands.keepFocus(() => flushSync(() => show(previous => ({ sample, count: (previous?.count ?? 0) + 1 }))));
      } });
    return { hands, player };
  });
  const { step: index, status, busy, done } = useSyncExternalStore(player.subscribe, player.state);
  const wide = useMedia(roomy);
  const step = steps[index]!;
  const over = status === 'end' || status === 'exploring';

  useEffect(() => {
    void player.replay();
    return () => {
      player.stop();
      current.current?.close();
    };
  }, [player]);
  useEffect(() => { if (!wide) player.pause(); }, [wide, player]);
  useEffect(() => {
    function takeOver(event: Event) { if (personal(event)) player.takeOver(); }
    function move(event: KeyboardEvent) {
      if (event.key !== 'F6' || player.state().status === 'exploring') return;
      event.preventDefault();
      const usable = 'textarea, button:enabled, [tabindex]';
      const control = steps[player.state().step]!.ring;
      const target = control && hands.find(typeof control === 'function' ? control(hands) : control);
      const inside = card.current?.contains(document.activeElement);
      (inside ? target?.matches(usable) ? target : target?.querySelector<HTMLElement>(usable)
        : card.current?.querySelector<HTMLElement>('[data-first]'))?.focus();
    }
    const kinds = ['pointerdown', 'click', 'keydown', 'input'];
    // Before the editor sees the event, so a simulated drag has ended when a real one begins.
    for (const kind of kinds) addEventListener(kind, takeOver, true);
    addEventListener('keydown', move, true);
    return () => {
      for (const kind of kinds) removeEventListener(kind, takeOver, true);
      removeEventListener('keydown', move, true);
    };
  }, [hands, player, steps]);

  // Focus starts in the card. When whatever held it goes away or is hidden, the next button takes it.
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (active && active !== document.body && active.getClientRects().length) return;
    (status === 'exploring' ? stage.current?.querySelector<HTMLElement>('.workbench-scene')
      : card.current?.querySelector<HTMLElement>('[data-first]'))?.focus({ preventScroll: true });
  }, [status]);

  useLayoutEffect(() => {
    if (status === 'exploring') return;
    function place() {
      const box = card.current!, halo = ring.current!;
      const control = !over && busy !== 'rebuilding' && step.ring;
      const target = control && hands.find(typeof control === 'function' ? control(hands) : control)?.getBoundingClientRect();
      const height = box.offsetHeight, width = box.offsetWidth;
      let left = (innerWidth - width) / 2, top = (innerHeight - height) / 2;
      halo.hidden = !target;
      if (target) {
        Object.assign(halo.style, { left: target.left - 5 + 'px', top: target.top - 5 + 'px',
          width: target.width + 10 + 'px', height: target.height + 10 + 'px' });
        if (step.side === 'right') [left, top] = [target.right + 18, target.bottom - height];
        if (step.side === 'left') {
          const pane = hands.find('inspector')?.getBoundingClientRect() ?? target;
          [left, top] = [pane.left - width - 18, target.top - 20];
        }
        if (step.side === 'below') [left, top] = [target.left - 20, target.bottom + 16];
        const scene = step.side === 'canvas' && hands.find('scene')?.getBoundingClientRect();
        // A narrow canvas can't hold the whole card, which then gives way on the left, clear of the Inspector.
        if (scene) [left, top] = [Math.min(scene.left + 18, scene.right - width - 18), scene.bottom - height - 14];
      }
      box.style.left = Math.max(12, Math.min(left, innerWidth - width - 12)) + 'px';
      box.style.top = Math.max(12, Math.min(top, innerHeight - height - 12)) + 'px';
    }
    // The editor moves its controls as it works, so follow them for as long as the card is open.
    let frame = 0;
    function follow() {
      player.look();
      place();
      frame = requestAnimationFrame(follow);
    }
    place();
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [hands, player, step, busy, over, status]);

  const still = !!busy || !wide;
  const state = !wide ? tooNarrow : busy === 'rebuilding' ? 'Setting up the sample scene…'
    : status === 'failed' ? 'This step didn’t finish. Replay the tour, or go back to your work.'
    : status === 'yours' ? done ? '✓ Done. Choose Next when you’re ready.' : 'Your turn. ' + (step.ask ?? 'Look around, then choose Next.')
    : status === 'paused' ? 'Paused' : 'Playing. Click in the editor to take over.';
  const limit = watchOnly(listing, session);
  // The tour's own changes leave the editor alone. Drawing it again between a person's input and React reading that
  // input would put the old value back.
  const editor = useMemo(() => shown && <SampleScene key={shown.count} sample={shown.sample} status={
    // The editor's own shortcuts stay out of the tour's buttons.
    <div className="tour-bar" onKeyDown={event => event.stopPropagation()}>
      <span className="tour-chip">Sample scene</span>
      {tours(player.pause)}
      <Button tone="quiet" onClick={exit}>Exit</Button>
    </div>} />, [shown, player, tours, exit]);
  // Screen readers hear a step from one string of its own. The parts on screen would each be read, and then all again.
  const spoken = !shown || busy === 'rebuilding' ? '' : (over ? [end.title + '.', end.body]
    : [`Step ${index + 1} of ${steps.length}. ${step.title}.`, step.body, step.note, !index && limit]).filter(Boolean).join(' ');
  const leave = <Button tone="quiet" onClick={exit}>Back to my work</Button>;
  return <>
    <HomeLink value={false}><div className="tour-stage" ref={stage} aria-busy={!!busy}>
      {editor}
    </div></HomeLink>
    {status !== 'exploring' && <div className="ember">
      <div className="tour-ring" ref={ring} aria-hidden="true" hidden />
      <div className="tour-cursor" ref={cursor} aria-hidden="true" hidden>
        <svg width="22" height="26" viewBox="0 0 22 26">
          <path d="M2 2v19l5-4.6 3.4 7.6 3.6-1.6-3.4-7.4H18z" fill="#fffaf5" stroke="#1d1a19" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      </div>
      <section className="tour-card" ref={card} role="dialog" aria-label={listing.name + ' tour'} aria-describedby="tour-hint"
        onKeyDown={event => { if (event.key === 'Escape') exit(); }}>
        {over ? <><h2>{end.title}</h2><p>{end.body}</p></> : <>
          <div className="tour-count"><span>{listing.name}</span><span><span className="tour-hint">Step </span>{index + 1} of {steps.length}</span></div>
          <h2>{step.title}</h2>
          <p>{step.body}</p>
          {step.note && <p className="tour-aside">{step.note}</p>}
          {!index && limit && <p className="tour-aside">{limit}</p>}
        </>}
        <div className="tour-hint" aria-live="polite" aria-atomic="true">{spoken}</div>
        <p id="tour-hint" className="tour-hint">Press F6 to move between this card and the highlighted control. Press Escape here to leave the tour.</p>
        {!over && !index && <div className="tour-pair">
          <div><Picture {...pair} pixels={pictures.get(pair.before)!} />Before</div>
          <span aria-hidden="true">→</span>
          <div><Picture {...pair} pixels={pictures.get(pair.after)!} />After</div>
        </div>}
        {!over && <div className="tour-parts" aria-hidden="true">{steps.map(({ title }, part) =>
          <i key={title} className={part <= index ? 'on' : ''} />)}</div>}
        {over ? <div className="tour-end" key="end">
          <Button data-first tone="primary" onClick={player.explore}>Try it in this sample</Button>
          <div className="tour-actions"><Button tone="quiet" onClick={player.replay}>Replay</Button>{leave}</div>
        </div> : status === 'failed' ? <div className="tour-actions" key="failed">
          <Button data-first tone="primary" onClick={player.replay}>Replay</Button>{leave}
        </div> : <div className="tour-actions" key="moves">
          <Button aria-disabled={still || !index} onClick={() => { if (!still) void player.back(); }}>Back</Button>
          <Button data-first aria-disabled={still} onClick={() => { if (!still) void player.toggle(); }}>
            {status === 'yours' ? 'Resume tour' : status === 'paused' ? 'Play' : 'Pause'}</Button>
          <Button {...status !== 'playing' && (done || status === 'paused') && { tone: 'primary' }} aria-disabled={still}
            onClick={() => { if (!still) void player.next(); }}>{index === steps.length - 1 ? 'Finish' : 'Next'}</Button>
        </div>}
        {!over && <div className={'tour-state' + (status === 'yours' && done ? ' done' : '')} role="status">{state}</div>}
      </section>
    </div>}
  </>;
}
