export interface UploadResult {
  filename: string;
  documentId: string;
  chunksCreated: number;
  embeddingsStored: boolean;
  message: string;
  uploadedAt: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface SupportedTypes {
  extensions: string[];
  maxFileSize: string;
  maxBatchSize: number;
}

export type UploadStatus = "idle" | "uploading" | "success" | "error";

