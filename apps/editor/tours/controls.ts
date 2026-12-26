/** The controls a tour can find. Changing a control's label never breaks a step. */
export type Control = 'candidate' | 'apply' | 'composer' | 'divider' | 'generate' | 'history' | 'in-scene' | 'inspector'
  | 'isolated' | 'layer-urn' | 'prompt' | 'redo' | 'scene' | 'undo';

/** Marks the real control, so that a step can find it by name. */
export const tour = (name: Control | `layer-${string}`) => ({ 'data-tour': name });
