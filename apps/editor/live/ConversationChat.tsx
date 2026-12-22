import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../../libs/ui/index.tsx';
import { HistoryControls, messageText, type IssueEntry, type useChatHistory } from '../home/Jobs.tsx';
import { WorkbenchIcon } from '../Workbench.tsx';
import type { ConversationComparison, ConversationEntry, projectConversation } from './conversation.ts';
import './conversation.css';

type Conversation = ReturnType<typeof projectConversation>;
type Filter = typeof filters[number];
type Entry = Extract<ConversationEntry, { kind: 'entry' }>;
const filters = ['All', 'Prompts', 'Comparisons', 'Issues'] as const;
const phaseNames = { concept: 'Concept', build: 'Build', redesign: 'Redesign' };
const routineActions = new Set(['pause', 'resume', 'cancel', 'retry', 'dismiss', 'select', 'refine']);
function routine({ entry }: Entry) {
  const { message } = entry;
  return message.kind === 'summary' || (message.kind === 'action' && routineActions.has(message.action.kind));
}
function attention(comparison: ConversationComparison) {
  return comparison.methods.filter(method => method.warnings.length || method.availability === 'blocked');
}
function highlighted(text: string, query: string) {
  const index = text.toLowerCase().indexOf(query);
  return index < 0 ? text : <>{text.slice(0, index)}<mark>{text.slice(index, index + query.length)}</mark>{text.slice(index + query.length)}</>;
}

export function useConversationChat({ conversation, reader, selected, select, renderIssue, card, thumbnail, targetName }: {
  conversation: Conversation; reader: ReturnType<typeof useChatHistory>;
  selected: string; select: (id: string) => void; renderIssue: (entry: IssueEntry) => ReactNode;
  card: (comparison: ConversationComparison, open: boolean) => ReactNode;
  targetName: (comparison: ConversationComparison) => string;
  thumbnail: (comparison: ConversationComparison) => ReactNode;
}) {
  const [filter, setFilter] = useState<Filter>('All');
  const [query, setQuery] = useState('');
  const [finding, setFinding] = useState(false);
  const [attentionOpen, setAttention] = useState(false);
  const [overrides, setOverrides] = useState(new Map<string, boolean>());
  const [destination, setDestination] = useState<string>();
  const [highlight, setHighlight] = useState<string>();
  const [away, setAway] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const timeline = useRef<HTMLDivElement>(null);
  const position = useRef<{ key: string; offset: number } | undefined>(undefined);
  const following = useRef(true);
  const pairs = [...conversation.comparisons.values()];
  const attentionItems = pairs.flatMap(pair => attention(pair).map(method => ({ pair, method })));
  const initialPairs = useRef(new Set(pairs.map(pair => pair.key)));
  const earlier = conversation.earlierComparisons.comparisons;
  const attached = new Set(pairs.map(pair => pair.receipt.request.actionId));
  const rows = conversation.entries.filter(row => row.kind === 'comparison'
    || !row.entry.comparisonId || !attached.has(row.entry.comparisonId) || row.entry.message.kind === 'issue');
  const phaseRuns: ConversationEntry[][] = [];
  for (const row of rows) {
    const tail = phaseRuns.at(-1);
    if (tail && tail[0]?.phase === row.phase) tail.push(row);
    else phaseRuns.push([row]);
  }
  const latestSelected = pairs.findLast(pair => pair.receipt.request.elementId === selected);
  const selectedPairKey = latestSelected?.key;
  useLayoutEffect(() => {
    if (!selectedPairKey) return;
    // A newer receipt should leave the currently expanded comparison in place.
    setOverrides(previous => previous.has(selectedPairKey) ? previous : new Map(previous).set(selectedPairKey, true));
  }, [selectedPairKey]);

  const matches = (row: ConversationEntry) => filter === 'All' ||
    (row.kind === 'comparison' ? filter !== 'Issues' || attention(row.comparison).length > 0
      : filter === 'Prompts' ? row.entry.message.kind === 'prompt'
        : filter === 'Issues' && row.entry.message.kind === 'issue');
  const toggle = (key: string, open: boolean) => setOverrides(previous => new Map(previous).set(key, open));
  const isOpen = (key: string, fallback = false) => overrides.get(key) ?? fallback;

  function reveal(key: string, pair?: ConversationComparison) {
    if (pair && pair.receipt.request.elementId !== selected) select(pair.receipt.request.elementId);
    setFilter('All');
    setFinding(false);
    setDestination(key);
    setHighlight(key);
    if (pair) toggle(pair.key, true);
  }
  function remember() {
    const scroll = timeline.current?.parentElement;
    if (!scroll || !scroll.clientHeight) return;
    const offset = scroll.getBoundingClientRect().top;
    const first = [...scroll.querySelectorAll<HTMLElement>('[data-chat-anchor]')]
      .find(node => node.getClientRects().length && node.getBoundingClientRect().bottom > offset);
    position.current = first?.dataset.chatAnchor ? {
      key: first.dataset.chatAnchor, offset: first.getBoundingClientRect().top - offset,
    } : undefined;
    following.current = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 24;
    setAway(!following.current);
  }
  useLayoutEffect(() => {
    const scroll = timeline.current?.parentElement;
    if (!scroll?.clientHeight) return;
    const anchors = [...scroll.querySelectorAll<HTMLElement>('[data-chat-anchor]')];
    if (destination === 'latest') scroll.scrollTop = scroll.scrollHeight;
    else if (destination) {
      const target = anchors.find(node => node.dataset.chatAnchor === destination);
      target?.scrollIntoView({ block: 'nearest' });
      const control = target?.querySelector<HTMLElement>('button') ?? target;
      control?.focus({ preventScroll: true });
    } else if (following.current) scroll.scrollTop = scroll.scrollHeight;
    else if (position.current) {
      const { key, offset } = position.current;
      const anchor = anchors.find(node => node.dataset.chatAnchor === key);
      if (anchor) scroll.scrollTop += anchor.getBoundingClientRect().top - scroll.getBoundingClientRect().top - offset;
    }
    if (destination) {
      remember();
      setDestination(undefined);
    }
  });
  useEffect(() => {
    const scroll = timeline.current?.parentElement;
    scroll?.addEventListener('scroll', remember, { passive: true });
    return () => scroll?.removeEventListener('scroll', remember);
  }, []);
  function entry(row: Entry) {
    const { message } = row.entry;
    const issue = message.kind === 'issue' && renderIssue({ ...row.entry, message });
    const found = highlight === row.key ? ' found' : '';
    if (message.kind === 'prompt') {
      const open = isOpen(row.key) || highlight === row.key;
      return <div key={row.key} data-chat-anchor={row.key} className={'conversation-entry prompt' + found}>
        <button aria-expanded={open} onClick={() => { setHighlight(undefined); toggle(row.key, !open); }}>
          <span className="conversation-prompt-author"><strong>You</strong>
            <WorkbenchIcon name={open ? 'down' : 'right'} small />
          </span>
          <span className="conversation-prompt-text">{message.prompt}</span>
        </button>
      </div>;
    }
    return <div key={row.key} data-chat-anchor={row.key} tabIndex={-1}
      className={'conversation-entry' + (message.kind === 'issue' ? ' issue' : '') + found}>
      {issue || messageText(message)}
    </div>;
  }
  function activity(list: Entry[]) {
    const chunks: Entry[][] = [];
    let run: Entry[] = [];
    for (const row of list) {
      if (routine(row)) run.push(row);
      else {
        if (run.length) chunks.push(run);
        run = [];
        chunks.push([row]);
      }
    }
    if (run.length) chunks.push(run);
    return chunks.map(chunk => {
      if (chunk.length < 3) return chunk.map(entry);
      const first = chunk[0]!;
      const key = 'updates:' + first.key;
      const open = isOpen(key) || chunk.some(row => row.key === highlight);
      return <div key={key} data-chat-anchor={key}>
        <button className="conversation-fold" aria-expanded={open} onClick={() => { setHighlight(undefined); toggle(key, !open); }}>
          <WorkbenchIcon name={open ? 'down' : 'right'} small /><b>{chunk.length} routine updates</b>
          <span>{messageText(first.entry.message)}</span>
        </button>
        {open && <div className="conversation-folded">{chunk.map(entry)}</div>}
      </div>;
    });
  }
  function comparison(pair: ConversationComparison) {
    const methodActivity = rowsForPair(pair, conversation.entries);
    const open = isOpen(pair.key, latestSelected === pair || !initialPairs.current.has(pair.key) ||
      (pair.receipt.request.elementId === selected && attention(pair).some(method => method.warnings.length)));
    return <section key={pair.key} aria-label={'Local comparison ' + (pairs.indexOf(pair) + 1)}
      data-chat-anchor={pair.key} tabIndex={-1}
      className={'conversation-card' + (open ? ' open' : '') + (highlight === pair.key ? ' found' : '')}>
      <button className="conversation-card-heading" aria-expanded={open} onClick={() => toggle(pair.key, !open)}>
        <WorkbenchIcon name={open ? 'down' : 'right'} small />
        <span><b>{targetName(pair)}</b> <small>Local comparison #{pairs.indexOf(pair) + 1}</small></span>
        {!open && <span className="conversation-minis">{thumbnail(pair)}</span>}
      </button>
      <p className="conversation-card-prompt chat-prompt">{pair.receipt.request.prompt}</p>
      {card(pair, open)}
      {open && methodActivity.length > 0 && <div className="conversation-card-body">
        <small>Activity · {methodActivity.length}</small>{activity(methodActivity)}
      </div>}
    </section>;
  }

  const needle = query.trim().toLowerCase();
  const hits = needle ? [
    ...pairs.map(pair => ({ key: pair.key, text: pair.receipt.request.prompt, pair })),
    ...conversation.entries.flatMap(row => row.kind === 'entry'
      ? [{ key: row.key, text: messageText(row.entry.message),
          pair: conversation.comparisons.get(row.entry.comparisonId ?? '') }] : []),
  ].filter(hit => hit.text.toLowerCase().includes(needle)) : [];
  return {
    header: <span className="conversation-count">{conversation.entries.length + earlier.length} loaded entries · {pairs.length} comparisons</span>,
    top: <>
      {attentionItems.length > 0 && <div className="conversation-attention">
        <button aria-expanded={attentionOpen} onClick={() => setAttention(!attentionOpen)}>
          <WorkbenchIcon name="warning" small />{attentionItems.length} need attention
          <WorkbenchIcon name={attentionOpen ? 'right' : 'down'} small />
        </button>
        {attentionOpen && <ul>{attentionItems.map(({ pair, method }) => {
          const name = method.member.workflow.id === 'flux-control' ? 'Structure Control' : 'Kontext';
          return <li key={method.member.jobId}><span>{name} · {method.availability === 'blocked' ? 'Blocked' : 'Warning'}</span>
            <Button onClick={() => reveal('method:' + method.member.jobId, pair)}>Show method</Button></li>;
        })}</ul>}
      </div>}
      <div className="conversation-find" onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFinding(false);
      }} onKeyDown={event => {
        if (event.key !== 'Escape' || !finding) return;
        event.stopPropagation();
        setFinding(false);
        search.current?.focus();
      }}>
        <label><WorkbenchIcon name="search" small />
          <input type="search" ref={search} aria-label="Find in Chat" placeholder="Find a prompt or message"
            value={query} onFocus={() => setFinding(true)}
            onChange={event => { setQuery(event.target.value); setFinding(true); }} /><kbd>/</kbd>
        </label>
        <div className="conversation-filters" role="group" aria-label="Show">{filters.map(name =>
          <button key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>{name}</button>)}</div>
        {finding && needle && <section className="conversation-results" aria-label="Find results">
          <h3>{hits.length ? 'Matches in Chat' : 'No loaded matches'}</h3>
          {hits.slice(0, 8).map(hit => <button key={hit.key} onClick={() => reveal(hit.key, hit.pair)}>
            {hit.pair ? thumbnail(hit.pair) : <WorkbenchIcon name="Chat" small />}
            <span>{hit.pair && <small>{targetName(hit.pair)}</small>}{highlighted(hit.text, needle)}</span>
          </button>)}
          <p>Searching loaded messages and all saved comparisons.{hits.length > 8 ? ' Showing the first 8.' : ''}</p>
          {reader.history.before && <Button disabled={reader.loadingEarlier} onClick={reader.earlier}>Earlier messages</Button>}
          {reader.earlierFailed && <p role="alert">Could not load earlier messages. Try again.</p>}
        </section>}
      </div>
    </>,
    timeline: <div ref={timeline} className="conversation-timeline">
      <HistoryControls reader={reader} hideEarlier={finding && !!needle} />
      {earlier.length > 0 && <section className="conversation-phase" hidden={filter === 'Issues' && !earlier.some(pair => attention(pair).length)}>
        <h3>Earlier comparisons</h3>
        {earlier.map(pair => <div key={pair.key} hidden={filter === 'Issues' && !attention(pair).length}>{comparison(pair)}</div>)}
      </section>}
      {phaseRuns.map((list, index) => {
        const phase = list[0]!.phase;
        const visible = list.filter(matches);
        const heading = phase ? phaseNames[phase] : undefined;
        const key = 'phase:' + (heading ?? 'activity') + ':' +
          phaseRuns.slice(index + 1).filter(run => run[0]!.phase === phase).length;
        const open = isOpen(key, true) || list.some(row => row.key === highlight ||
          (row.kind === 'comparison' && row.comparison.methods.some(method => highlight === 'method:' + method.member.jobId
            || method.activity.some(item => highlight === 'entry:' + item.sequence))));
        return <section key={key} className="conversation-phase" hidden={!visible.length}>
          {heading && <button className="conversation-phase-heading" aria-expanded={open}
            onClick={() => { setHighlight(undefined); toggle(key, !open); }}>
            <WorkbenchIcon name={open ? 'down' : 'right'} small /><strong>{heading}</strong>
            <span>{visible.length} entries</span>
          </button>}
          <div className="conversation-phase-entries" hidden={!open}>{list.flatMap((row, index) => {
            if (row.kind === 'comparison') return [<div key={row.key} hidden={!matches(row)}>{comparison(row.comparison)}</div>];
            if (list[index - 1]?.kind === 'entry') return [];
            const end = list.findIndex((item, next) => next > index && item.kind === 'comparison');
            return activity(list.slice(index, end < 0 ? undefined : end).filter(matches) as Entry[]);
          })}</div>
        </section>;
      })}
      {(away || filter !== 'All' || highlight) && <button className="conversation-latest" onClick={() => {
        setFilter('All'); setQuery(''); setFinding(false); setHighlight(undefined); setDestination('latest');
        search.current?.focus({ preventScroll: true });
        setFinding(false);
      }}><WorkbenchIcon name="down" small />Back to latest</button>}
    </div>,
  };
}

function rowsForPair(pair: ConversationComparison, entries: ConversationEntry[]) {
  return entries.filter((row): row is Entry => row.kind === 'entry' &&
    row.entry.comparisonId === pair.receipt.request.actionId && row.entry.message.kind !== 'issue');
}
