import { FileText, Clock, Layers, CheckCircle } from "lucide-react";
import type { UploadResult } from "../types";
import "./UploadHistory.css";

interface UploadHistoryProps {
  uploads: UploadResult[];
}

function formatTime(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function UploadHistory({ uploads }: UploadHistoryProps) {
  return (
    <div className="history-card">
      <div className="card-header">
        <h2 className="card-title">Processing History</h2>
        <p className="card-description">
          Recently uploaded documents
        </p>
      </div>

      {uploads.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <FileText size={32} strokeWidth={1.5} />
          </div>
          <p className="empty-text">No documents processed yet</p>
          <p className="empty-hint">Upload a document to get started</p>
        </div>
      ) : (
        <div className="history-list">
          {uploads.map((upload, index) => (
            <div
              key={upload.documentId}
              className="history-item"
              style={{ animationDelay: `${index * 0.05}s` }}
            >
              <div className="item-icon">
                <FileText size={18} strokeWidth={1.5} />
              </div>

              <div className="item-content">
                <p className="item-filename">{upload.filename}</p>
                <div className="item-meta">
                  <span className="meta-item">
                    <Layers size={12} />
                    {upload.chunksCreated} chunks
                  </span>
                  <span className="meta-item">
                    <Clock size={12} />
                    {formatTime(upload.uploadedAt)}
                  </span>
                </div>
              </div>

              <div className="item-status">
                <CheckCircle size={16} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

