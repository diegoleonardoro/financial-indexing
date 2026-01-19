import { useState, useCallback, useRef } from "react";
import { Upload, File, CheckCircle, AlertCircle, Loader2 } from "lucide-react";
import type { UploadResult, UploadStatus, ApiResponse } from "../types";
import "./FileUploader.css";

interface FileUploaderProps {
  onUploadComplete: (result: UploadResult) => void;
}

const SUPPORTED_EXTENSIONS = [".txt", ".pdf", ".docx", ".md"];

export function FileUploader({ onUploadComplete }: FileUploaderProps) {
  const [status, setStatus] = useState<UploadStatus>("idle");
  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string>("");
  const inputRef = useRef<HTMLInputElement>(null);

  const isValidFile = (file: File): boolean => {
    const ext = "." + file.name.split(".").pop()?.toLowerCase();
    return SUPPORTED_EXTENSIONS.includes(ext);
  };

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    setError(null);

    const file = e.dataTransfer.files[0];
    if (file && isValidFile(file)) {
      setSelectedFile(file);
    } else {
      setError(`Unsupported file type. Supported: ${SUPPORTED_EXTENSIONS.join(", ")}`);
    }
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (file && isValidFile(file)) {
      setSelectedFile(file);
    } else if (file) {
      setError(`Unsupported file type. Supported: ${SUPPORTED_EXTENSIONS.join(", ")}`);
    }
  };

  const handleUpload = async () => {
    if (!selectedFile) return;

    setStatus("uploading");
    setError(null);
    setProgress("Uploading file...");

    try {
      const formData = new FormData();
      formData.append("document", selectedFile);

      setProgress("Processing document...");

      const response = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const data: ApiResponse<UploadResult> = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Upload failed");
      }

      setProgress("Complete!");
      setStatus("success");

      if (data.data) {
        onUploadComplete({
          ...data.data,
          uploadedAt: new Date().toISOString(),
        });
      }

      // Reset after a moment
      setTimeout(() => {
        setStatus("idle");
        setSelectedFile(null);
        setProgress("");
      }, 2000);
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Upload failed");
      setProgress("");
    }
  };

  const handleClear = () => {
    setSelectedFile(null);
    setError(null);
    setStatus("idle");
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  };

  return (
    <div className="uploader-card">
      <div className="card-header">
        <h2 className="card-title">Upload Document</h2>
        <p className="card-description">
          Drop a file or click to browse
        </p>
      </div>

      <div
        className={`drop-zone ${dragActive ? "active" : ""} ${selectedFile ? "has-file" : ""} ${status === "error" ? "error" : ""}`}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        onClick={() => !selectedFile && inputRef.current?.click()}
      >
        <input
          ref={inputRef}
          type="file"
          accept={SUPPORTED_EXTENSIONS.join(",")}
          onChange={handleChange}
          className="file-input"
        />

        {!selectedFile ? (
          <div className="drop-content">
            <div className="drop-icon">
              <Upload size={28} strokeWidth={1.5} />
            </div>
            <p className="drop-text">
              <span className="drop-highlight">Click to upload</span> or drag and drop
            </p>
            <p className="drop-hint">
              {SUPPORTED_EXTENSIONS.join(", ")} up to 50MB
            </p>
          </div>
        ) : (
          <div className="file-preview">
            <div className="file-icon">
              <File size={24} strokeWidth={1.5} />
            </div>
            <div className="file-info">
              <p className="file-name">{selectedFile.name}</p>
              <p className="file-size">
                {(selectedFile.size / 1024).toFixed(1)} KB
              </p>
            </div>
            {status === "idle" && (
              <button
                className="clear-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  handleClear();
                }}
              >
                Remove
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="error-message">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {status === "uploading" && (
        <div className="progress-indicator">
          <Loader2 size={16} className="spinner" />
          <span>{progress}</span>
        </div>
      )}

      {status === "success" && (
        <div className="success-message">
          <CheckCircle size={16} />
          <span>Document processed successfully!</span>
        </div>
      )}

      <button
        className={`upload-btn ${status === "uploading" ? "loading" : ""}`}
        onClick={handleUpload}
        disabled={!selectedFile || status === "uploading" || status === "success"}
      >
        {status === "uploading" ? (
          <>
            <Loader2 size={18} className="spinner" />
            Processing...
          </>
        ) : status === "success" ? (
          <>
            <CheckCircle size={18} />
            Done!
          </>
        ) : (
          <>
            <Upload size={18} />
            Upload & Process
          </>
        )}
      </button>
    </div>
  );
}

