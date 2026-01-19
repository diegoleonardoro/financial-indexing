import { useState } from "react";
import {
  Link,
  CheckCircle,
  AlertCircle,
  Loader2,
  FileText,
  Building2,
  Calendar,
} from "lucide-react";
import "./SecUrlIngester.css";

interface IngestMeta {
  cik?: string;
  ticker?: string;
  companyName?: string;
  formType?: string;
  periodEnd?: string;
  filingDate?: string;
}

interface IngestResult {
  parentId: string;
  deduped: boolean;
  profile: {
    docType: string;
    hasIxbrl: boolean;
    hasTables: boolean;
    totalChars: number;
    totalTokensEst: number;
    sectionCount: number;
  };
  plan: {
    multivector: boolean;
    raptor: boolean;
    embedKinds: string[];
  };
  stats: {
    chunks: number;
    tables: number;
    facts: number;
  };
}

interface SecUrlIngesterProps {
  onIngestComplete?: (result: IngestResult) => void;
}

type Status = "idle" | "ingesting" | "success" | "error";

export function SecUrlIngester({ onIngestComplete }: SecUrlIngesterProps) {
  const [url, setUrl] = useState("");
  const [meta, setMeta] = useState<IngestMeta>({});
  const [showMetaFields, setShowMetaFields] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState<IngestResult | null>(null);

  const isValidUrl = (urlString: string): boolean => {
    try {
      new URL(urlString);
      return true;
    } catch {
      return false;
    }
  };

  const isSecUrl = (urlString: string): boolean => {
    try {
      const parsed = new URL(urlString);
      return parsed.hostname.includes("sec.gov");
    } catch {
      return false;
    }
  };

  const handleIngest = async () => {
    if (!url || !isValidUrl(url)) {
      setError("Please enter a valid URL");
      return;
    }

    setStatus("ingesting");
    setError(null);
    setResult(null);
    setProgress("Fetching document...");

    try {
      setProgress("Parsing and analyzing document...");

      const response = await fetch("/api/ingest/url", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url, meta }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Ingestion failed");
      }

      setProgress("Complete!");
      setStatus("success");
      setResult(data.data);

      if (onIngestComplete && data.data) {
        onIngestComplete(data.data);
      }

      // Reset after a moment
      setTimeout(() => {
        setStatus("idle");
        setProgress("");
      }, 3000);
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Ingestion failed");
      setProgress("");
    }
  };

  const handleClear = () => {
    setUrl("");
    setMeta({});
    setError(null);
    setStatus("idle");
    setResult(null);
    setProgress("");
  };

  return (
    <div className="sec-ingester-card">
      <div className="card-header">
        <div className="header-icon">
          <Building2 size={20} />
        </div>
        <div>
          <h2 className="card-title">SEC Filing URL</h2>
          <p className="card-description">
            Paste an SEC EDGAR filing URL for intelligent indexing
          </p>
        </div>
      </div>

      <div className="url-input-group">
        <div className="url-input-wrapper">
          <Link size={18} className="url-icon" />
          <input
            type="url"
            className={`url-input ${error ? "error" : ""}`}
            placeholder="https://www.sec.gov/Archives/edgar/data/..."
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setError(null);
            }}
            disabled={status === "ingesting"}
          />
          {url && (
            <button
              className="clear-url-btn"
              onClick={handleClear}
              disabled={status === "ingesting"}
            >
              ×
            </button>
          )}
        </div>

        {url && isSecUrl(url) && (
          <div className="url-badge sec">
            <FileText size={12} />
            SEC EDGAR
          </div>
        )}
        {url && !isSecUrl(url) && isValidUrl(url) && (
          <div className="url-badge other">
            <FileText size={12} />
            External URL
          </div>
        )}
      </div>

      <button
        className="meta-toggle"
        onClick={() => setShowMetaFields(!showMetaFields)}
      >
        {showMetaFields ? "Hide" : "Add"} filing metadata (optional)
      </button>

      {showMetaFields && (
        <div className="meta-fields">
          <div className="meta-row">
            <input
              type="text"
              placeholder="Ticker (e.g., AAPL)"
              value={meta.ticker || ""}
              onChange={(e) => setMeta({ ...meta, ticker: e.target.value })}
            />
            <input
              type="text"
              placeholder="CIK"
              value={meta.cik || ""}
              onChange={(e) => setMeta({ ...meta, cik: e.target.value })}
            />
          </div>
          <div className="meta-row">
            <input
              type="text"
              placeholder="Company Name"
              value={meta.companyName || ""}
              onChange={(e) => setMeta({ ...meta, companyName: e.target.value })}
            />
            <input
              type="text"
              placeholder="Form Type (10-K, 10-Q)"
              value={meta.formType || ""}
              onChange={(e) => setMeta({ ...meta, formType: e.target.value })}
            />
          </div>
          <div className="meta-row">
            <input
              type="text"
              placeholder="Period End (YYYY-MM-DD)"
              value={meta.periodEnd || ""}
              onChange={(e) => setMeta({ ...meta, periodEnd: e.target.value })}
            />
            <input
              type="text"
              placeholder="Filing Date (YYYY-MM-DD)"
              value={meta.filingDate || ""}
              onChange={(e) => setMeta({ ...meta, filingDate: e.target.value })}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="error-message">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {status === "ingesting" && (
        <div className="progress-indicator">
          <Loader2 size={16} className="spinner" />
          <span>{progress}</span>
        </div>
      )}

      {status === "success" && result && (
        <div className="success-result">
          <div className="success-header">
            <CheckCircle size={16} />
            <span>{result.deduped ? "Document already indexed!" : "Document indexed successfully!"}</span>
          </div>
          <div className="result-stats">
            <div className="stat">
              <span className="stat-value">{result.stats.chunks}</span>
              <span className="stat-label">Chunks</span>
            </div>
            <div className="stat">
              <span className="stat-value">{result.stats.tables}</span>
              <span className="stat-label">Tables</span>
            </div>
            <div className="stat">
              <span className="stat-value">{result.stats.facts}</span>
              <span className="stat-label">iXBRL Facts</span>
            </div>
          </div>
          <div className="result-meta">
            <span className={`badge ${result.profile.hasIxbrl ? "active" : ""}`}>
              {result.profile.hasIxbrl ? "iXBRL Detected" : "No iXBRL"}
            </span>
            <span className={`badge ${result.plan.multivector ? "active" : ""}`}>
              {result.plan.multivector ? "MultiVector" : "Basic"}
            </span>
            {result.plan.raptor && <span className="badge active">RAPTOR</span>}
          </div>
        </div>
      )}

      <button
        className={`ingest-btn ${status === "ingesting" ? "loading" : ""}`}
        onClick={handleIngest}
        disabled={!url || status === "ingesting" || status === "success"}
      >
        {status === "ingesting" ? (
          <>
            <Loader2 size={18} className="spinner" />
            Indexing...
          </>
        ) : status === "success" ? (
          <>
            <CheckCircle size={18} />
            Done!
          </>
        ) : (
          <>
            <Calendar size={18} />
            Index Filing
          </>
        )}
      </button>
    </div>
  );
}

