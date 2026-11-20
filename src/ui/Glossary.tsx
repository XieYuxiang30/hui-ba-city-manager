import {
  createContext, useCallback, useContext, useMemo, useState,
  type ReactNode,
} from 'react';
import {
  buildTermCard, findTermById, getGlossaryLabels, searchGlossary, type TermCard,
} from '../engine/glossary';
import type { GlossaryTerm } from '../engine/types';

const SEEN_KEY = 'hui-ba-glossary:seen:v1';

interface GlossaryContextValue {
  seen: Set<string>;
  active: TermCard | null;
  openTerm: (termId: string) => void;
  closeTerm: () => void;
}

const GlossaryContext = createContext<GlossaryContextValue | null>(null);

function readSeen(): Set<string> {
  try {
    const raw = globalThis.localStorage?.getItem(SEEN_KEY);
    return new Set<string>(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set<string>();
  }
}

export function GlossaryProvider({ children }: { children: ReactNode }) {
  const [seen, setSeen] = useState<Set<string>>(readSeen);
  const [active, setActive] = useState<TermCard | null>(null);

  const openTerm = useCallback((termId: string) => {
    const term = findTermById(termId);
    if (!term) {
      return;
    }
    setActive(buildTermCard(term));
    setSeen((previous) => {
      if (previous.has(termId)) {
        return previous;
      }
      const next = new Set(previous);
      next.add(termId);
      try {
        globalThis.localStorage?.setItem(SEEN_KEY, JSON.stringify([...next]));
      } catch {
        // 存储不可用时仍保留本次会话状态
      }
      return next;
    });
  }, []);

  const closeTerm = useCallback(() => setActive(null), []);
  const value = useMemo(() => ({ seen, active, openTerm, closeTerm }), [seen, active, openTerm, closeTerm]);
  const labels = getGlossaryLabels();

  return (
    <GlossaryContext.Provider value={value}>
      {children}
      {active && (
        <div className="term-modal-backdrop" onClick={closeTerm} role="presentation">
          <section className="term-modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-label={active.term}>
            <div className="panel-heading">
              <h2>{active.term}</h2>
              <button type="button" onClick={closeTerm}>{labels.closeLabel}</button>
            </div>
            <h4>{labels.definitionTitle}</h4>
            <p>{active.definition}</p>
            <h4>{labels.systemsTitle}</h4>
            <p className="mono">{active.systems.join(' · ')}</p>
            <h4>{labels.configTitle}</h4>
            <p className="mono">{active.configFields.join(' · ')}</p>
          </section>
        </div>
      )}
    </GlossaryContext.Provider>
  );
}

function useGlossaryContext(): GlossaryContextValue {
  const context = useContext(GlossaryContext);
  if (!context) {
    throw new Error('Term 必须放在 GlossaryProvider 内');
  }
  return context;
}

export function Term({ term, children }: { term: string; children?: ReactNode }) {
  const resolved = useMemo(() =>
    searchGlossary(term).find((item) => item.term === term || item.aliases.includes(term)), [term]);
  const { seen, openTerm } = useGlossaryContext();
  if (!resolved) {
    return <>{children ?? term}</>;
  }
  const isNew = !seen.has(resolved.termId);
  return (
    <button
      type="button"
      className={`term-link ${isNew ? 'term-new' : ''}`}
      title={getGlossaryLabels().openLabel}
      onClick={() => openTerm(resolved.termId)}
    >
      {children ?? term}
    </button>
  );
}

function TermRow({ term }: { term: GlossaryTerm }) {
  const { openTerm } = useGlossaryContext();
  const labels = getGlossaryLabels();
  return (
    <article className="term-row">
      <div>
        <strong>{term.term}</strong>
        <span className="muted"> · {term.aliases.join(' / ')}</span>
      </div>
      <p>{term.definition}</p>
      <p className="mono muted">{term.systems.join(' · ')} · {term.configFields.join(' · ')}</p>
      <button type="button" onClick={() => openTerm(term.termId)}>{labels.openLabel}</button>
    </article>
  );
}

export function GlossaryPanel() {
  const [query, setQuery] = useState('');
  const labels = getGlossaryLabels();
  const results = useMemo(() => searchGlossary(query), [query]);
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>{labels.title}</h2>
        <span className="tag">{labels.countLabel.replace('{count}', String(results.length))}</span>
      </div>
      <input
        className="glossary-search"
        value={query}
        placeholder={labels.searchPlaceholder}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="term-list">
        {results.map((term) => <TermRow key={term.termId} term={term} />)}
        {results.length === 0 && <p className="muted">{labels.emptyResult}</p>}
      </div>
    </section>
  );
}
