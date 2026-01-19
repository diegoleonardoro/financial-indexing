import { useState } from "react";
import { FileUploader } from "./components/FileUploader";
import { SecUrlIngester } from "./components/SecUrlIngester";
import { UploadHistory } from "./components/UploadHistory";
import { Header } from "./components/Header";
import type { UploadResult } from "./types";
import "./App.css";

type TabType = "upload" | "sec";

function App() {
  const [uploads, setUploads] = useState<UploadResult[]>([]);
  const [activeTab, setActiveTab] = useState<TabType>("sec");

  const handleUploadComplete = (result: UploadResult) => {
    setUploads((prev) => [result, ...prev]);
  };

  const handleIngestComplete = (result: any) => {
    // Convert ingest result to upload result format for history
    const uploadResult: UploadResult = {
      filename: result.parentId,
      documentId: result.parentId,
      chunksCreated: result.stats.chunks + result.stats.tables,
      embeddingsStored: !result.deduped,
      message: result.deduped 
        ? "Document already indexed (deduplicated)"
        : `Indexed ${result.stats.chunks} chunks, ${result.stats.tables} tables, ${result.stats.facts} iXBRL facts`,
      uploadedAt: new Date().toISOString(),
    };
    setUploads((prev) => [uploadResult, ...prev]);
  };

  return (
    <div className="app">
      <Header />
      
      <main className="main-content">
        <div className="container">
          <section className="hero-section">
            <h1 className="hero-title">
              Financial <span className="highlight">Intelligence</span>
            </h1>
            <p className="hero-description">
              Index SEC filings and financial documents for AI-powered search and analysis.
            </p>
          </section>

          <div className="content-grid">
            <div className="upload-section">
              <div className="tab-switcher">
                <button
                  className={`tab-btn ${activeTab === "sec" ? "active" : ""}`}
                  onClick={() => setActiveTab("sec")}
                >
                  SEC Filing URL
                </button>
                <button
                  className={`tab-btn ${activeTab === "upload" ? "active" : ""}`}
                  onClick={() => setActiveTab("upload")}
                >
                  Upload File
                </button>
              </div>

              {activeTab === "sec" ? (
                <SecUrlIngester onIngestComplete={handleIngestComplete} />
              ) : (
                <FileUploader onUploadComplete={handleUploadComplete} />
              )}
            </div>

            <div className="history-section">
              <UploadHistory uploads={uploads} />
            </div>
          </div>
        </div>
      </main>

      <footer className="footer">
        <p>Powered by LangChain, Pinecone & MongoDB</p>
      </footer>
    </div>
  );
}

export default App;

