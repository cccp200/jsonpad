export interface DocumentSummary {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface Document extends DocumentSummary {
  content: string;
}
