import type { DocumentSummary } from '../types';

interface DocumentListProps {
  documents: DocumentSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}

export function DocumentList({ documents, selectedId, onSelect, onDelete }: DocumentListProps) {
  if (documents.length === 0) {
    return <p className="document-list-empty">No saved documents yet.</p>;
  }

  return (
    <ul className="document-list">
      {documents.map((doc) => (
        <li key={doc.id} className={doc.id === selectedId ? 'selected' : ''}>
          <button className="document-list-item" onClick={() => onSelect(doc.id)}>
            {doc.name}
          </button>
          <button
            className="document-list-delete"
            aria-label={`Delete ${doc.name}`}
            onClick={() => onDelete(doc.id)}
          >
            ✕
          </button>
        </li>
      ))}
    </ul>
  );
}
