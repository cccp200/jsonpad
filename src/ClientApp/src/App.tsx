import { useCallback, useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { createDocument, deleteDocument, getDocument, listDocuments, updateDocument } from './api';
import { DocumentList } from './components/DocumentList';
import { JsonTree, type JsonTreeHandle } from './components/JsonTree';
import type { DocumentSummary } from './types';
import './App.css';

interface AuthUser {
  name: string;
}

async function fetchAuthUser(): Promise<AuthUser | null> {
  try {
    const response = await fetch('/.auth/me');
    if (!response.ok) return null;
    const principals = await response.json();
    const principal = principals?.[0];
    return principal ? { name: principal.userDetails ?? 'Signed in user' } : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [content, setContent] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [pasteCollapsed, setPasteCollapsed] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [query, setQuery] = useState('');
  const [matchInfo, setMatchInfo] = useState({ count: 0, activeIndex: 0 });
  const [loadNonce, setLoadNonce] = useState(0);
  const jsonTreeRef = useRef<JsonTreeHandle>(null);
  const handleMatchInfoChange = useCallback(
    (info: { count: number; activeIndex: number }) => setMatchInfo(info),
    [],
  );

  useEffect(() => {
    void refreshDocuments();
    void fetchAuthUser().then(setUser);
  }, []);

  async function refreshDocuments() {
    try {
      setDocuments(await listDocuments());
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleSelect(id: string) {
    setError(null);
    try {
      const doc = await getDocument(id);
      setSelectedId(doc.id);
      setName(doc.name);
      setContent(doc.content);
      setQuery('');
      setLoadNonce((n) => n + 1);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function handleNew() {
    setSelectedId(null);
    setName('');
    setContent('');
    setError(null);
    setQuery('');
    setLoadNonce((n) => n + 1);
  }

  function handleSearchKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (e.shiftKey) {
      jsonTreeRef.current?.prevMatch();
    } else {
      jsonTreeRef.current?.nextMatch();
    }
  }

  function handleFormat() {
    try {
      setContent(JSON.stringify(JSON.parse(content), null, 2));
      setError(null);
    } catch {
      setError('Content is not valid JSON.');
    }
  }

  async function handleSave() {
    if (!name.trim()) {
      setError('Name is required.');
      return;
    }
    try {
      JSON.parse(content);
    } catch {
      setError('Content is not valid JSON.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (selectedId) {
        await updateDocument(selectedId, name, content);
      } else {
        const created = await createDocument(name, content);
        setSelectedId(created.id);
      }
      await refreshDocuments();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragOver(true);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setContent(reader.result);
        setError(null);
        setPasteCollapsed(false);
      }
    };
    reader.readAsText(file);
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this document?')) return;
    try {
      await deleteDocument(id);
      if (id === selectedId) handleNew();
      await refreshDocuments();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>jsonpad</h1>
        {user && (
          <span className="app-user">
            {user.name} · <a href="/.auth/logout">Sign out</a>
          </span>
        )}
      </header>

      <div className="app-body">
        <aside className="app-sidebar">
          <button className="new-document-button" onClick={handleNew}>
            + New
          </button>
          <DocumentList
            documents={documents}
            selectedId={selectedId}
            onSelect={handleSelect}
            onDelete={handleDelete}
          />
        </aside>

        <main className="app-main">
          <div className="top-row">
            <input
              className="name-input"
              placeholder="Document name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <div className="search-input-wrapper">
              <input
                className="search-input"
                placeholder="Search…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleSearchKeyDown}
              />
              {query && (
                <button
                  type="button"
                  className="search-clear"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  title="Clear search"
                >
                  ×
                </button>
              )}
            </div>
            {query && (
              <span className="search-count">
                {matchInfo.count === 0 ? '0 results' : `${matchInfo.activeIndex + 1}/${matchInfo.count}`}
              </span>
            )}
          </div>
          <div
            className={`editor-row ${isDragOver ? 'drag-over' : ''}`}
            onDragOver={handleDragOver}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
          >
            <div className={`paste-pane ${pasteCollapsed ? 'paste-pane-collapsed' : ''}`}>
              <button
                type="button"
                className="paste-pane-toggle"
                onClick={() => setPasteCollapsed((c) => !c)}
                aria-label={pasteCollapsed ? 'Show paste area' : 'Hide paste area'}
                title={pasteCollapsed ? 'Show paste area' : 'Hide paste area'}
              >
                {pasteCollapsed ? '»' : '«'}
              </button>
              {!pasteCollapsed && (
                <textarea
                  className="json-textarea"
                  placeholder="Paste JSON here… or drop a .json file"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  spellCheck={false}
                />
              )}
            </div>
            <JsonTree
              ref={jsonTreeRef}
              content={content}
              query={query}
              resetKey={String(loadNonce)}
              onMatchInfoChange={handleMatchInfoChange}
            />
          </div>
          {error && <p className="error-message">{error}</p>}
          <div className="actions">
            <button onClick={handleFormat}>Format</button>
            <button onClick={handleSave} disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </main>
      </div>
    </div>
  );
}
