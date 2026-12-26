import type { Session } from '../home/http.ts';

export type Listing = {
  id: 'redesign' | 'arrange'; name: string; text: string; time: string; needsGeneration: boolean;
  // Started by Play all, so the tours after this one follow by themselves.
  series?: boolean;
};

/** The tours that exist, in the order the menu shows them. Their steps and artwork load when one starts. */
export const tours: readonly Listing[] = [
  { id: 'redesign', name: 'Redesign a prop', text: 'Describe a new look, compare it and apply it', time: 'About 1 min', needsGeneration: true },
  { id: 'arrange', name: 'Arrange the scene', text: 'Move, resize, lock and undo', time: 'About 1 min', needsGeneration: false },
];

/** Every account can watch every tour. This says when it can't do the same on its own projects. */
export function watchOnly({ needsGeneration }: Listing, session: Pick<Session, 'generationDisabled'>) {
  return needsGeneration && session.generationDisabled
    ? 'Generation is off for your account, so you can only watch this for now.' : undefined;
}

// Where the Workbench shows both side panes.
export const roomy = '(min-width: 1100px)';
export const tooNarrow = 'Tours need a window at least 1100 px wide. Widen this window to start one.';
