import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { Button } from '../../../libs/ui/index.tsx';
import type { Session } from '../home/http.ts';
import type { SceneController } from '../scene/controller.ts';
import { roomy, tooNarrow, tours, watchOnly, type Listing } from './list.ts';
import './menu.css';

export type OpenScene = Pick<SceneController, 'dirty' | 'conflict' | 'offline' | 'subscribe'>;

export function useMedia(query: string) {
  const [media] = useState(() => matchMedia(query));
  return useSyncExternalStore(listener => {
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, () => media.matches);
}

const load = async () => {
  // The hosted app's security policy needs this first, as it does for a project.
  await import('pixi.js/unsafe-eval');
  const { openTour } = await import('./Tour.tsx');
  return openTour();
};
/** What a loaded tour shows. Nothing is loaded until someone starts one. */
export type Loaded = Awaited<ReturnType<typeof load>>;

/** The Tours button and its menu. A tour hides the open project, so it starts only once every edit is saved. */
export function Tours({ session, scene, start, disabled = false, opened }: {
  session: Session; scene: RefObject<OpenScene | null>; disabled?: boolean;
  start: (listing: Listing, loaded: Loaded) => void; opened?: (() => void) | undefined;
}) {
  const [shown, show] = useState(false);
  const open = shown && !disabled;
  const [note, tell] = useState('');
  const wide = useMedia(roomy);
  const attempt = useRef(0);
  const entry = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  // Closing the menu calls off a tour that is still waiting to start.
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !entry.current?.contains(event.target)) show(false);
    }
    addEventListener('pointerdown', outside, true);
    return () => {
      attempt.current++;
      tell('');
      removeEventListener('pointerdown', outside, true);
    };
  }, [open]);
  useLayoutEffect(() => {
    if (open) (menu.current?.querySelector<HTMLElement>('button:enabled') ?? menu.current)?.focus();
  }, [open]);

  async function saved(wanted: () => boolean) {
    while (wanted()) {
      const controller = scene.current;
      if (controller?.dirty && (controller.conflict || controller.offline)) {
        tell('Your last change isn’t saved yet. Save it, then start a tour.');
        return false;
      }
      if (!navigator.onLine || controller?.offline) {
        tell('You’re offline. Reconnect, then start a tour.');
        return false;
      }
      if (!controller?.dirty) return true;
      tell('Saving your changes…');
      await new Promise<void>(resolve => {
        const stop = controller.subscribe(() => { stop(); resolve(); });
      });
    }
    return false;
  }
  async function begin(listing: Listing) {
    const mine = ++attempt.current;
    const wanted = () => mine === attempt.current;
    if (!await saved(wanted)) return;
    tell('Loading the tour…');
    try {
      const loaded = await load();
      // An edit can arrive while the tour loads. Nothing can come between this answer and hiding the project.
      if (await saved(wanted) && matchMedia(roomy).matches) flushSync(() => { show(false); start(listing, loaded); });
    } catch (error) {
      console.error('Tour did not load', error);
      if (wanted()) tell('The tour couldn’t load. Check your connection, then try again.');
    }
  }
  return <div className="tour-entry" ref={entry} onKeyDown={event => {
    if (event.key !== 'Escape' || !open) return;
    event.stopPropagation();
    show(false);
    entry.current?.querySelector('button')?.focus();
  }}>
    <Button className="tour-button" aria-haspopup="dialog" aria-expanded={open} disabled={disabled} onClick={() => {
      if (!open) opened?.();
      show(!open);
    }}>
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
        <circle cx="7" cy="7" r="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M5.7 4.4v5.2L9.8 7z" fill="currentColor" />
      </svg>Tours</Button>
    {open && <div className="tour-menu" role="dialog" aria-label="Tours" tabIndex={-1} ref={menu}>
      <h2>Tours</h2>
      <p>Short walkthroughs in a sample scene. Your own projects aren’t touched.</p>
      <ul>{tours.map(listing => {
        const limit = watchOnly(listing, session);
        return <li key={listing.id}><button type="button" className="tour-row" disabled={!wide} onClick={() => begin(listing)}>
          <strong>{listing.name}</strong><span>{listing.time}</span>
          <small>{listing.text}</small>{limit && <small>{limit}</small>}
        </button></li>;
      })}</ul>
      <p className="tour-note" role="status">{wide ? note : tooNarrow}</p>
    </div>}
  </div>;
}
