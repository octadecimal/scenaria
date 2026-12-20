import { useEffect, useRef, useState, type ButtonHTMLAttributes } from 'react';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'primary' | 'quiet';
};

export function Button({ tone, className, ...props }: ButtonProps) {
  return <button type="button" {...props} className={['ember-button', tone, className].filter(Boolean).join(' ')} />;
}

export function PanelToggle({ label, expanded, controls, onToggle }: {
  label: string;
  expanded: boolean;
  controls: string;
  onToggle: () => void;
}) {
  const action = `${expanded ? 'Hide' : 'Show'} ${label}`;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const open = !dismissed && (hovered || focused);
  useEffect(() => {
    if (!open) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') setDismissed(true);
    }
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [open]);
  return <span className="panel-toggle"
    onMouseEnter={() => { setHovered(true); setDismissed(false); }}
    onMouseLeave={() => setHovered(false)}>
    <Button tone="quiet" aria-label={action} aria-controls={controls} aria-expanded={expanded}
      onFocus={() => { setFocused(true); setDismissed(false); }}
      onBlur={() => setFocused(false)}
      onClick={onToggle}>
      {label}
    </Button>
    {open && <span className="panel-hint" role="tooltip">{action}</span>}
  </span>;
}

export function Divider({ label, controls, axis, value, min, max, step, unitsPerPixel = 1, onChange, className }: {
  label: string;
  controls: string;
  axis: 'x' | 'y';
  value: number;
  min: number;
  max: number;
  step: number;
  unitsPerPixel?: number | (() => number);
  onChange: (value: number) => void;
  className?: string;
}) {
  const drag = useRef<{ id: number; origin: number; start: number; scale: number } | null>(null);
  const change = (next: number) => onChange(Math.round(Math.max(min, Math.min(max, next))));
  const coordinate = ({ clientX, clientY }: { clientX: number; clientY: number }) => axis === 'x' ? clientX : clientY;
  return <div
    className={['ember-divider', className].filter(Boolean).join(' ')}
    role="separator"
    tabIndex={0}
    aria-label={label}
    aria-controls={controls}
    aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
    aria-valuemin={min}
    aria-valuemax={max}
    aria-valuenow={value}
    onPointerDown={event => {
      if (event.button !== 0 || drag.current) return;
      event.currentTarget.focus();
      event.currentTarget.setPointerCapture(event.pointerId);
      const scale = typeof unitsPerPixel === 'function' ? unitsPerPixel() : unitsPerPixel;
      drag.current = { id: event.pointerId, origin: coordinate(event), start: value, scale };
    }}
    onPointerMove={event => {
      const active = drag.current;
      if (active?.id === event.pointerId) change(active.start + (coordinate(event) - active.origin) * active.scale);
    }}
    onLostPointerCapture={event => {
      if (drag.current?.id === event.pointerId) drag.current = null;
    }}
    onKeyDown={event => {
      const direction = typeof unitsPerPixel === 'number' ? Math.sign(unitsPerPixel) : 1;
      const keys: Record<string, number> = axis === 'x'
        ? { ArrowLeft: value - step * direction, ArrowRight: value + step * direction }
        : { ArrowUp: value - step * direction, ArrowDown: value + step * direction };
      const next = event.key === 'Home' ? min : event.key === 'End' ? max : keys[event.key];
      if (next === undefined) return;
      event.preventDefault();
      change(next);
    }}
  />;
}

export function FieldError({ id, children }: { id: string; children: string }) {
  return <p id={id} className="ember-error" role="alert">{children}</p>;
}
