import {
  forwardRef,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

interface JsonTreeProps {
  content: string;
  query: string;
  resetKey: string;
  onMatchInfoChange?: (info: { count: number; activeIndex: number }) => void;
}

export interface JsonTreeHandle {
  nextMatch: () => void;
  prevMatch: () => void;
}

interface MatchInfo {
  selfMatches: Set<string>;
  ancestorMatches: Set<string>;
}

const EMPTY_MATCH_INFO: MatchInfo = { selfMatches: new Set(), ancestorMatches: new Set() };

function tryParse(content: string): { data?: unknown; error?: string } {
  if (!content.trim()) return { data: undefined, error: undefined };
  try {
    return { data: JSON.parse(content) as unknown, error: undefined };
  } catch {
    return { data: undefined, error: 'Invalid JSON — fix it to see the tree.' };
  }
}

function entriesOf(value: unknown): Array<readonly [string, unknown]> {
  if (Array.isArray(value)) return value.map((item, i) => [String(i), item] as const);
  return Object.entries(value as Record<string, unknown>);
}

function getValueAtPath(data: unknown, path: string): unknown {
  if (path === '') return data;
  let current = data;
  for (const segment of path.split('/').filter(Boolean)) {
    if (current === null || typeof current !== 'object') return undefined;
    current = Array.isArray(current) ? current[Number(segment)] : (current as Record<string, unknown>)[segment];
  }
  return current;
}

function collectContainerPaths(value: unknown, path: string, out: Set<string>) {
  if (value === null || typeof value !== 'object') return;
  out.add(path);
  for (const [key, child] of entriesOf(value)) {
    collectContainerPaths(child, `${path}/${key}`, out);
  }
}

function computeMatchInfo(data: unknown, query: string): MatchInfo {
  const selfMatches = new Set<string>();
  const ancestorMatches = new Set<string>();
  if (!query) return { selfMatches, ancestorMatches };
  const q = query.toLowerCase();

  function visit(value: unknown, name: string | undefined, path: string): boolean {
    let matchedHere = name !== undefined && name.toLowerCase().includes(q);
    let childMatched = false;

    if (value !== null && typeof value === 'object') {
      for (const [key, child] of entriesOf(value)) {
        if (visit(child, key, `${path}/${key}`)) childMatched = true;
      }
    } else if (String(value).toLowerCase().includes(q)) {
      matchedHere = true;
    }

    if (matchedHere) selfMatches.add(path);
    if (matchedHere || childMatched) ancestorMatches.add(path);
    return matchedHere || childMatched;
  }

  visit(data, undefined, '');
  return { selfMatches, ancestorMatches };
}

function highlightMatches(text: string, query: string): ReactNode {
  if (!query) return text;
  const q = query.toLowerCase();
  const lower = text.toLowerCase();
  const parts: ReactNode[] = [];
  let i = 0;
  let idx = lower.indexOf(q, i);
  let key = 0;
  while (idx !== -1) {
    if (idx > i) parts.push(text.slice(i, idx));
    parts.push(
      <mark key={key++} className="json-search-mark">
        {text.slice(idx, idx + q.length)}
      </mark>,
    );
    i = idx + q.length;
    idx = lower.indexOf(q, i);
  }
  parts.push(text.slice(i));
  return parts;
}

export const JsonTree = forwardRef<JsonTreeHandle, JsonTreeProps>(function JsonTree(
  { content, query, resetKey, onMatchInfoChange },
  ref,
) {
  const [collapsedPaths, setCollapsedPaths] = useState<Set<string>>(new Set());
  const [focusedPath, setFocusedPath] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [matchPositions, setMatchPositions] = useState<number[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const matchElementsRef = useRef<HTMLElement[]>([]);

  const parsed = useMemo(() => tryParse(content), [content]);
  const matchInfo = useMemo(
    () => (parsed.data !== undefined ? computeMatchInfo(parsed.data, query) : EMPTY_MATCH_INFO),
    [parsed.data, query],
  );
  const allContainerPaths = useMemo(() => {
    const out = new Set<string>();
    if (parsed.data !== undefined) collectContainerPaths(parsed.data, '', out);
    return out;
  }, [parsed.data]);

  useLayoutEffect(() => {
    setCollapsedPaths(new Set());
    setFocusedPath('');
  }, [resetKey]);

  useLayoutEffect(() => {
    setActiveIndex(0);
  }, [query, parsed.data]);

  useLayoutEffect(() => {
    const container = scrollRef.current;
    if (!container) {
      matchElementsRef.current = [];
      setMatchPositions([]);
      return;
    }

    function recompute() {
      if (!container) return;
      const nodes = Array.from(container.querySelectorAll<HTMLElement>('[data-json-match="true"]'));
      matchElementsRef.current = nodes;
      const scrollHeight = container.scrollHeight || 1;
      const clientHeight = container.clientHeight;
      setMatchPositions(nodes.map((el) => (el.offsetTop / scrollHeight) * clientHeight));
    }

    recompute();
    const observer = new ResizeObserver(recompute);
    observer.observe(container);
    return () => observer.disconnect();
  }, [query, parsed.data, collapsedPaths]);

  useLayoutEffect(() => {
    matchElementsRef.current.forEach((el, i) => {
      el.classList.toggle('json-search-active', i === activeIndex);
    });
    matchElementsRef.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, matchPositions]);

  useLayoutEffect(() => {
    onMatchInfoChange?.({ count: matchPositions.length, activeIndex });
  }, [matchPositions, activeIndex, onMatchInfoChange]);

  function setActiveIndexClamped(i: number) {
    const total = matchElementsRef.current.length;
    if (total === 0) return;
    setActiveIndex(((i % total) + total) % total);
  }

  function stepMatch(delta: number) {
    setActiveIndex((i) => {
      const total = matchElementsRef.current.length;
      if (total === 0) return i;
      return ((i + delta) % total + total) % total;
    });
  }

  useImperativeHandle(ref, () => ({
    nextMatch: () => stepMatch(1),
    prevMatch: () => stepMatch(-1),
  }), []);

  function toggleCollapse(path: string) {
    setCollapsedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function handleTreeKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const container = scrollRef.current;
    if (!container) return;
    const currentEl = (e.target as HTMLElement).closest<HTMLElement>('[data-json-path]');
    if (!currentEl) return;
    const path = currentEl.dataset.jsonPath ?? '';
    const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-json-path]'));
    const idx = rows.indexOf(currentEl);

    function focusRowAt(i: number) {
      const el = rows[i];
      if (!el) return;
      setFocusedPath(el.dataset.jsonPath ?? '');
      el.focus();
    }

    const value = getValueAtPath(parsed.data, path);
    const isContainer = value !== null && typeof value === 'object';

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        focusRowAt(idx + 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        focusRowAt(idx - 1);
        break;
      case 'ArrowRight':
        e.preventDefault();
        if (!isContainer) break;
        if (collapsedPaths.has(path)) {
          toggleCollapse(path);
        } else {
          focusRowAt(idx + 1);
        }
        break;
      case 'ArrowLeft':
        e.preventDefault();
        if (isContainer && !collapsedPaths.has(path)) {
          toggleCollapse(path);
        } else if (path !== '') {
          const parentPath = path.slice(0, path.lastIndexOf('/'));
          focusRowAt(rows.findIndex((el) => (el.dataset.jsonPath ?? '') === parentPath));
        }
        break;
      case 'Home':
        e.preventDefault();
        focusRowAt(0);
        break;
      case 'End':
        e.preventDefault();
        focusRowAt(rows.length - 1);
        break;
      case 'Enter':
      case ' ':
        if (!isContainer) break;
        e.preventDefault();
        toggleCollapse(path);
        break;
      default:
        break;
    }
  }

  const hasContainers = allContainerPaths.size > 0;

  return (
    <div className="json-tree-pane">
      <div className="json-tree-toolbar">
        <button type="button" disabled={!hasContainers} onClick={() => setCollapsedPaths(new Set())}>
          Expand all
        </button>
        <button
          type="button"
          disabled={!hasContainers}
          onClick={() => setCollapsedPaths(new Set(allContainerPaths))}
        >
          Collapse all
        </button>
      </div>
      <div className="json-tree-body">
        {parsed.error && <p className="json-tree-message">{parsed.error}</p>}
        {!parsed.error && parsed.data === undefined && (
          <p className="json-tree-message">Nothing to browse yet.</p>
        )}
        {!parsed.error && parsed.data !== undefined && (
          <div
            className="json-tree-scroll"
            ref={scrollRef}
            role="tree"
            onKeyDown={handleTreeKeyDown}
          >
            <JsonNode
              value={parsed.data}
              path=""
              query={query}
              selfMatches={matchInfo.selfMatches}
              ancestorMatches={matchInfo.ancestorMatches}
              collapsedPaths={collapsedPaths}
              toggleCollapse={toggleCollapse}
              focusedPath={focusedPath}
              onFocusPath={setFocusedPath}
            />
          </div>
        )}
        <div className="json-tree-ruler">
          {matchPositions.map((top, i) => (
            <div
              key={i}
              className={`json-ruler-tick ${i === activeIndex ? 'active' : ''}`}
              style={{ top }}
              onClick={() => setActiveIndexClamped(i)}
            />
          ))}
        </div>
      </div>
    </div>
  );
});

interface JsonNodeProps {
  name?: string;
  isIndex?: boolean;
  value: unknown;
  path: string;
  query: string;
  selfMatches: Set<string>;
  ancestorMatches: Set<string>;
  collapsedPaths: Set<string>;
  toggleCollapse: (path: string) => void;
  focusedPath: string;
  onFocusPath: (path: string) => void;
}

function JsonNode({
  name,
  isIndex,
  value,
  path,
  query,
  selfMatches,
  ancestorMatches,
  collapsedPaths,
  toggleCollapse,
  focusedPath,
  onFocusPath,
}: JsonNodeProps) {
  const tabIndex = focusedPath === path ? 0 : -1;

  if (value !== null && typeof value === 'object') {
    const isArray = Array.isArray(value);
    const entries = entriesOf(value);
    const openBracket = isArray ? '[' : '{';
    const closeBracket = isArray ? ']' : '}';
    const forceExpand = Boolean(query) && ancestorMatches.has(path);
    const effectiveCollapsed = collapsedPaths.has(path) && !forceExpand;
    const isSelfMatch = Boolean(query) && selfMatches.has(path);

    return (
      <div className="json-node">
        <div
          className="json-node-row json-toggle-row"
          data-json-match={isSelfMatch ? 'true' : undefined}
          data-json-path={path}
          role="treeitem"
          aria-expanded={!effectiveCollapsed}
          tabIndex={tabIndex}
          onFocus={() => onFocusPath(path)}
          onClick={() => {
            onFocusPath(path);
            toggleCollapse(path);
          }}
        >
          <span className="json-toggle">{entries.length === 0 ? '' : effectiveCollapsed ? '▸' : '▾'}</span>
          <NodeLabel name={name} isIndex={isIndex} query={query} />
          <span className="json-bracket">{openBracket}</span>
          {effectiveCollapsed && (
            <>
              <span className="json-summary">
                {entries.length} {isArray ? 'items' : 'keys'}
              </span>
              <span className="json-bracket">{closeBracket}</span>
            </>
          )}
        </div>
        {!effectiveCollapsed && (
          <div className="json-children">
            {entries.map(([key, item]) => (
              <JsonNode
                key={key}
                name={key}
                isIndex={isArray}
                value={item}
                path={`${path}/${key}`}
                query={query}
                selfMatches={selfMatches}
                ancestorMatches={ancestorMatches}
                collapsedPaths={collapsedPaths}
                toggleCollapse={toggleCollapse}
                focusedPath={focusedPath}
                onFocusPath={onFocusPath}
              />
            ))}
          </div>
        )}
        {!effectiveCollapsed && <div className="json-node-row json-bracket-close">{closeBracket}</div>}
      </div>
    );
  }

  const isSelfMatch = Boolean(query) && selfMatches.has(path);
  return (
    <div
      className="json-node-row json-leaf"
      data-json-match={isSelfMatch ? 'true' : undefined}
      data-json-path={path}
      role="treeitem"
      tabIndex={tabIndex}
      onFocus={() => onFocusPath(path)}
      onClick={() => onFocusPath(path)}
    >
      <NodeLabel name={name} isIndex={isIndex} query={query} />
      <span className={`json-value json-value-${typeof value === 'object' ? 'null' : typeof value}`}>
        <ValueText value={value} query={query} />
      </span>
    </div>
  );
}

function NodeLabel({ name, isIndex, query }: { name?: string; isIndex?: boolean; query: string }) {
  if (name === undefined) return null;
  if (isIndex) {
    return <span className="json-index">{highlightMatches(name, query)}:</span>;
  }
  return (
    <span className="json-key">
      &quot;{highlightMatches(name, query)}&quot;:
    </span>
  );
}

function ValueText({ value, query }: { value: unknown; query: string }) {
  if (value === null) return <>null</>;
  if (typeof value === 'string') {
    return <>&quot;{highlightMatches(value, query)}&quot;</>;
  }
  return <>{highlightMatches(String(value), query)}</>;
}
