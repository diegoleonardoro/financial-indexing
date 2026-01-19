export interface DocumentMetadata {
  source: string;
  filename: string;
  uploadedAt: string;
  chunkIndex?: number;
  totalChunks?: number;
  [key: string]: unknown;
}

export interface ProcessedDocument {
  id: string;
  content: string;
  metadata: DocumentMetadata;
}

export interface ChunkedDocument {
  pageContent: string;
  metadata: DocumentMetadata;
}

export interface EmbeddingResult {
  documentId: string;
  chunksProcessed: number;
  success: boolean;
  error?: string;
}

export interface UploadResult {
  filename: string;
  documentId: string;
  chunksCreated: number;
  embeddingsStored: boolean;
  message: string;
}

