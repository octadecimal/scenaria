/** The controls a tour can find. Changing a control's label never breaks a step. */
export type Control = 'candidate' | 'apply' | 'board' | 'composer' | 'divider' | 'draw' | 'generate' | 'history' | 'in-scene' | 'inspector'
  | 'isolated' | 'layer-urn' | 'lock-urn' | 'paint' | 'part' | 'prompt' | 'redo' | 'resize' | 'scene' | 'selection' | 'side-by-side'
  | 'stretch' | 'undo' | 'width';

/** Marks the real control, so that a step can find it by name. */
export const tour = (name: Control | `layer-${string}` | `lock-${string}`) => ({ 'data-tour': name });
