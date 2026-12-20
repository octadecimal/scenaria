import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { JobSnapshot } from '../../../libs/contracts/index.ts';
import { jobClient } from '../../../libs/job-client/index.ts';
import { Concepts, denied, Project, read } from './http.ts';

type State = { project: Project; snapshot: JobSnapshot; concepts: Concepts };

export function useProject(id: string, csrf: string, signal: AbortSignal, expire: () => void) {
  const path = '/projects/' + id;
  const client = useMemo(() => jobClient(id, csrf, signal), [id, csrf, signal]);
  const [state, setState] = useState<State>();
  const [offline, setOffline] = useState(false);
  const generation = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // All events invalidate the view, including changes to a draft or frozen approval.
  // A slower read must never replace a later snapshot or a command's response.
  const refresh = useCallback(async function load(known?: JobSnapshot) {
    const current = ++generation.current;
    clearTimeout(timer.current);
    try {
      const [project, snapshot, concepts] = await Promise.all([
        read(path, Project, signal),
        known ?? read(path + '/jobs', JobSnapshot, signal),
        read(path + '/concepts', Concepts, signal),
      ]);
      if (current !== generation.current || signal.aborted) return;
      const plans = concepts.directions.map(draft => draft.plan);
      if (concepts.current) plans.push(concepts.current.frozen.approval);
      if (project.projectId !== id || snapshot.projectId !== id ||
        plans.some(plan => plan.projectId !== id || plan.sceneId !== project.sceneId)) return expire();
      setOffline(false);
      setState({ project, snapshot, concepts });
    } catch (error) {
      if (signal.aborted || current !== generation.current) return;
      if (denied(error)) return expire();
      setOffline(true);
      timer.current = setTimeout(load, 1500);
    }
  }, [id, path, signal, expire]);

  useEffect(() => {
    const scope = new AbortController();
    const active = AbortSignal.any([signal, scope.signal]);
    jobClient(id, csrf, active).follow({
      snapshot: refresh,
      event: () => { void refresh(); },
      denied: expire,
    });
    return () => {
      scope.abort();
      ++generation.current;
      clearTimeout(timer.current);
    };
  }, [id, csrf, refresh, signal, expire]);

  return { state, offline, client, refresh, path };
}
