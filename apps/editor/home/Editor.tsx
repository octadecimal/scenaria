import { Activity, createContext, lazy, Suspense, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { Id } from '../../../libs/contracts/index.ts';
import { Button, FieldError } from '../../../libs/ui/index.tsx';
import { JobHttpError } from '../../../libs/job-client/index.ts';
import { conceptRequest, Created, denied, Project, read, request, Session } from './http.ts';
import '../workspace.css';
import './home.css';

const Review = lazy(() => import('./Review.tsx'));
export const OpenScene = createContext<RefObject<{ readonly dirty: boolean } | null> | null>(null);
const route = Id.safeParse(/^\/project\/([^/]+)\/?$/.exec(location.pathname)?.[1]);
const loading = <p className="panel-copy" role="status">Connecting to Scenerra…</p>;

export function Frame({ status, children }: { status?: ReactNode; children: ReactNode }) {
  return <main className="ember scenerra">
    <header className="app-bar">
      <a className="brand" href="/" aria-label="Scenerra Home"><span className="brand-mark" />Scenerra</a>
      <div className="app-status">{status}</div>
    </header>
    {children}
  </main>;
}

function SignIn({ session, signal, signedIn }: {
  session: Session; signal: AbortSignal; signedIn: (session: Session) => void;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return <Frame><section className="workspace-home sign-in">
    <h1>Sign in to Scenerra</h1>
    <p className="home-description">Open your projects or start a new scene.</p>
    <form className="prompt-card" onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      const fields = new FormData(event.currentTarget);
      setError('');
      setBusy(true);
      try {
        signedIn(await read('/session', Session, signal, session.csrfToken, Object.fromEntries(fields)));
      } catch (error) {
        if (error instanceof JobHttpError && error.status === 403) location.reload();
        setError(error instanceof JobHttpError && [400, 401].includes(error.status)
          ? 'Check your username and password.' : 'Sign-in unavailable. Try again in a moment.');
        setBusy(false);
      }
    }}>
      <label>Username<input name="username" autoComplete="username" required maxLength={64} /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <FieldError id="login-error">{error}</FieldError>}
      <Button type="submit" tone="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
    </form>
  </section></Frame>;
}

function Home({ status, session, signal, expire }: {
  status: ReactNode; session: Session; signal: AbortSignal; expire: () => void;
}) {
  const [projects, setProjects] = useState<Project[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState('');
  const id = useRef('');
  useEffect(() => {
    void (async () => {
      try {
        const list = await read('/projects', Project.array(), signal);
        // The shared cookie jar may have changed while the list was in flight.
        const current = await read('/session', Session, signal);
        if (current.account?.id !== session.account?.id || current.csrfToken !== session.csrfToken) return expire();
        setProjects(list);
      } catch (error) {
        if (denied(error)) expire();
        else setError('Could not load recent projects. Reload to try again.');
      }
    })();
  }, [session, signal, expire]);

  return <Frame status={status}><div className="workspace-home">
    <section>
      <h1>What scene should we build?</h1>
      <p className="home-description">Describe the setting, mood and elements of your scene.</p>
      <form className="prompt-card" onSubmit={async event => {
        event.preventDefault();
        if (busy || !prompt.trim()) return;
        setBusy(true);
        setError('');
        id.current ||= crypto.randomUUID();
        try {
          const result = await read('/concepts', Created, signal, session.csrfToken, conceptRequest(prompt, id.current));
          location.assign('/project/' + result.project.projectId);
        } catch (error) {
          if (denied(error)) return expire();
          setBusy(false);
          setError('Could not confirm creation. Try the same prompt again to retrieve your project.');
        }
      }}>
        <label htmlFor="scene-prompt">Scene prompt</label>
        <textarea id="scene-prompt" rows={4} value={prompt} required maxLength={8192} disabled={busy}
          placeholder="A moonlit garden with a gilded frame and lanterns on each side…"
          onChange={event => { id.current = ''; setPrompt(event.target.value); }} />
        <div className="prompt-actions"><span>Landscape · One direction</span>
          <Button type="submit" tone="primary" disabled={busy || !prompt.trim()}>
            {busy ? 'Creating project…' : 'Generate concept'}
          </Button>
        </div>
        {error && <FieldError id="home-error">{error}</FieldError>}
      </form>
    </section>
    <section>
      <h2>Recent projects</h2>
      {!projects ? loading : projects.length === 0 ? <p>Your first project will appear here.</p> :
        projects.map(project => <Button key={project.projectId} className="project-row"
          onClick={() => location.assign('/project/' + project.projectId)}>
          <span className="project-details"><strong>{project.name}</strong><span>Landscape · 1 scene</span></span>
          <span aria-hidden="true">→</span>
        </Button>)}
    </section>
  </div></Frame>;
}

export function Editor() {
  const scene = useRef<{ readonly dirty: boolean } | null>(null);
  const [session, setSession] = useState<Session>();
  const [privacy, setPrivacy] = useState<{ resume?: () => void }>();
  const [error, setError] = useState('');
  const [scope] = useState(() => new AbortController());
  const { signal } = scope;
  const [channel] = useState(() => new BroadcastChannel('scenerra-session'));
  const [expire] = useState(() => () => {
    if (signal.aborted) return;
    scope.abort();
    setSession(undefined);
    location.replace('/');
  });

  useEffect(() => {
    function restore(event: PageTransitionEvent) {
      if (event.persisted) location.reload();
    }
    function leave() {
      scope.abort();
      channel.close();
      document.body.hidden = true;
    }
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', restore);
    read('/session', Session, signal).then(setSession, () => setError('Could not connect to Scenerra.'));
    return () => {
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', restore);
      channel.close();
      scope.abort();
    };
  }, [channel, scope, signal]);

  useEffect(() => {
    if (!session) return;
    let verification: AbortController | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let signOut: 'pending' | 'rechecking' | undefined;
    function verify(privateHidden: boolean, resume = false) {
      if (signal.aborted) return;
      verification?.abort();
      clearTimeout(retry);
      retry = undefined;
      verification = new AbortController();
      const active = AbortSignal.any([signal, verification.signal]);
      const deadline = AbortSignal.any([active, AbortSignal.timeout(5000)]);
      void read('/session', Session, deadline).then(current => {
        if (active.aborted) return;
        if (current.csrfToken !== session?.csrfToken || current.account?.id !== session.account?.id) return expire();
        verification = undefined;
        // A valid read can overtake a delayed DELETE. Never reveal private
        // content on a timer. Recheck before allowing an explicit return.
        if (signOut && !resume) {
          if (signOut === 'pending') {
            signOut = 'rechecking';
            retry = setTimeout(() => verify(true), 1000);
          } else {
            setPrivacy({ resume: () => {
              setPrivacy({});
              verify(true, true);
            } });
          }
          return;
        }
        signOut = undefined;
        setPrivacy(undefined);
      }, error => {
        if (active.aborted) return;
        if (denied(error)) return expire();
        if (privateHidden) retry = setTimeout(() => verify(true), 1000);
        else verification = undefined;
      });
    }
    function check() {
      if (!document.hidden && !verification && !retry) verify(false);
    }
    // A delayed broadcast can belong to a previous login. Keep drafts hidden
    // until we verify this exact session, including in a background tab.
    channel.onmessage = event => {
      if (session.account) flushSync(() => setPrivacy({}));
      if (session.account && event.data === 'signing-out') {
        // The sender may close before the server revokes the session.
        signOut = 'pending';
        verification?.abort();
        verification = undefined;
        clearTimeout(retry);
        retry = setTimeout(() => verify(true), 5000);
        return;
      }
      verify(!!session.account);
    };
    const timer = setInterval(check, 30000);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      verification?.abort();
      clearTimeout(retry);
      channel.onmessage = null;
      clearInterval(timer);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [channel, session, signal, expire]);

  if (error) return <Frame><div className="workspace-home"><p role="alert">{error}</p>
    <Button onClick={() => location.reload()}>Reconnect</Button></div></Frame>;
  if (!session) return <Frame>{loading}</Frame>;
  if (!session.account) return <SignIn session={session} signal={signal} signedIn={next => {
    channel.postMessage('changed');
    setSession(next);
  }} />;

  async function signOut() {
    if (!session || signal.aborted) return;
    if (scene.current?.dirty && !window.confirm('Sign out and discard unsaved scene changes?')) return;
    channel.postMessage('signing-out');
    scope.abort();
    setSession(undefined);
    try {
      await request('/session', AbortSignal.timeout(5000), session.csrfToken);
      channel.postMessage('changed');
      location.replace('/');
    } catch {
      setError('Could not verify sign-out. Reconnect and check your account.');
    }
  }
  const status = <span className="user-menu">{session.account.username}
    <Button tone="quiet" onClick={signOut}>Sign out</Button></span>;
  return <>
    {privacy && <Frame>{privacy.resume ? <div className="workspace-home">
      <p role="status">Sign-out is unconfirmed. Your session is still active.</p>
      <Button onClick={privacy.resume}>Continue session</Button>
    </div> : loading}</Frame>}
    <OpenScene.Provider value={scene}><Activity mode={privacy ? 'hidden' : 'visible'}>
      {route.success
        ? <Suspense fallback={<Frame>{loading}</Frame>}><Review id={route.data} session={session}
            signal={signal} expire={expire} status={status} /></Suspense>
        : <Home session={session} signal={signal} expire={expire} status={status} />}
    </Activity></OpenScene.Provider>
  </>;
}
