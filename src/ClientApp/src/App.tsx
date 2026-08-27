import { useEffect, useState } from 'react';
import { createDocument, deleteDocument, getDocument, listDocuments, updateDocument } from './api';
import { DocumentList } from './components/DocumentList';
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
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function handleNew() {
    setSelectedId(null);
    setName('');
    setContent('');
    setError(null);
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
          <input
            className="name-input"
            placeholder="Document name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <textarea
            className="json-textarea"
            placeholder="Paste JSON here…"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            spellCheck={false}
          />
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
