import { useState } from 'react';
import { Button, FieldError, PanelToggle } from '../../../libs/ui/index.tsx';
import { group, regionOf, setGrid, setRegion, siblings, ungroup, type Edit, type Plan } from './plan.ts';

type Props = {
  plan: Plan;
  editing: boolean;
  invalid: boolean;
  selected: string;
  select: (id: string) => void;
  edit: (change: Edit) => void;
  toggleEdit: () => void;
};

function NumberField({ label, value, onChange }: {
  label: string; value: number; onChange: (value: number) => void;
}) {
  return <label>{label}<input type="number" step="1" value={Number.isFinite(value) ? value : ''}
    onChange={event => onChange(event.target.valueAsNumber)} /></label>;
}

export function PlanInspector({ plan, editing, invalid, selected, select, edit, toggleEdit }: Props) {
  const [open, setOpen] = useState(true);
  const [checked, check] = useState<string[]>([]);
  const { elements, roots, grid } = plan;
  const active = elements.find(item => item.id === selected);
  const region = active && regionOf(plan, active);
  const family = siblings(plan, selected);
  const index = family.indexOf(selected);
  function move(delta: number) {
    edit(draft => {
      const list = siblings(draft, selected);
      list.splice(index, 1);
      list.splice(index + delta, 0, selected);
    });
  }
  function tree(ids: string[], ancestors: string[] = []) {
    return <ul className="layer-list">{ids.map(id => {
      const item = elements.find(node => node.id === id);
      if (!item || ancestors.includes(id)) return null;
      return <li key={id}>
        <div className="cr-row">
          {editing && <input type="checkbox" aria-label={'Group ' + item.name}
            checked={checked.includes(id)} disabled={!!checked.length && !ids.includes(checked[0]!)}
            onChange={event => check(event.target.checked ? [...checked, id] : checked.filter(key => key !== id))} />}
          <Button tone="quiet" aria-pressed={editing && selected === id} onClick={() => {
            if (!editing) toggleEdit();
            select(id);
          }}>
            <span className={'layer-mark ' + item.kind} aria-hidden="true" />
            <span>{item.name || 'Untitled'}</span><small>{item.kind}</small>
          </Button>
        </div>
        {item.kind === 'group' && tree(item.children, [...ancestors, id])}
      </li>;
    })}</ul>;
  }

  return <>
    <div className="cr-heading">
      <PanelToggle label="Build plan" controls="concept-plan" expanded={open} onToggle={() => setOpen(!open)} />
      <span>{elements.length} elements</span>
      <Button onClick={() => { setOpen(true); check([]); toggleEdit(); }}>{editing ? 'Done' : 'Edit'}</Button>
    </div>
    {invalid && <FieldError id="invalid-plan">Check names, required roles and source bounds. Use a valid grid with room for each cell.</FieldError>}
    <div id="concept-plan" hidden={!open}>
      {tree(roots)}
      {!editing ? <p className="panel-copy">{grid.columns} × {grid.rows} reels · Revision {plan.planRevision}</p> :
        <div className="cr-fields">
          <div className="cr-row">
            <Button disabled={checked.length < 2} onClick={() => {
              edit(draft => select(group(draft, checked)));
              check([]);
            }}>Group selected</Button>
            {active?.kind === 'group' && <Button onClick={() => {
              edit(draft => ungroup(draft, active));
              check([]);
              select(active.children[0]!);
            }}>Ungroup</Button>}
          </div>
          {active && <>
            <label>Element name<input value={active.name} onChange={event => {
              const value = event.target.value;
              edit(draft => { draft.elements.find(item => item.id === selected)!.name = value; });
            }} /></label>
            <div className="cr-row">
              <Button disabled={index <= 0} onClick={() => move(-1)}>Move up</Button>
              <Button disabled={index < 0 || index === family.length - 1} onClick={() => move(1)}>Move down</Button>
            </div>
            {region && <>
              <strong>{active.kind === 'reels' ? 'Opening' : 'Subject'} · source pixels</strong>
              <div className="cr-numbers">
                {(['x', 'y', 'width', 'height'] as const).map(key => <NumberField key={key}
                  label={key[0]!.toUpperCase() + key.slice(1)} value={region[key]}
                  onChange={value => edit(setRegion(selected, { ...region, [key]: value }))} />)}
              </div>
            </>}
          </>}
          <strong>Reel grid</strong>
          <div className="cr-numbers">
            <NumberField label="Columns" value={grid.columns} onChange={n => edit(draft => setGrid(draft, n, grid.rows))} />
            <NumberField label="Rows" value={grid.rows} onChange={n => edit(draft => setGrid(draft, grid.columns, n))} />
          </div>
        </div>}
    </div>
  </>;
}
