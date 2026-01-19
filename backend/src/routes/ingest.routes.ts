// src/routes/ingest.routes.ts
import { Router } from "express";
import multer from "multer";
import { IngestController } from "../controllers/ingest.controller.js";
import { IndexingEngine } from "../indexing/indexing.engine.js";
import { documentStore } from "../storage/documentStore.js";
import { vectorStore } from "../vector/vectorStore.js";
import { embeddingProvider } from "../llm/embeddingProvider.js";
import { llmProvider } from "../llm/llmProvider.js";

const router = Router();

// Configure multer for in-memory file uploads (for HTML/XML filings)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25MB max
  },
  fileFilter: (_req, file, cb) => {
    const mime = file.mimetype.toLowerCase();
    const allowed =
      mime.includes("text") ||
      mime.includes("html") ||
      mime.includes("xml") ||
      mime.includes("json");

    if (allowed) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${file.mimetype}`));
    }
  },
});

// Create the indexing engine with all dependencies
const engine = new IndexingEngine(
  documentStore,
  vectorStore,
  embeddingProvider,
  llmProvider
);

// Create the controller
const controller = new IngestController(engine);

/**
 * POST /api/ingest/url
 * Ingest a document from a URL (e.g., SEC EDGAR filing).
 * 
 * Request body:
 * {
 *   "url": "https://www.sec.gov/Archives/edgar/data/...",
 *   "meta": {
 *     "cik": "1318605",
 *     "ticker": "TSLA",
 *     "companyName": "Tesla, Inc.",
 *     "formType": "10-K"
 *   }
 * }
 */
router.post("/url", controller.ingestUrl);

/**
 * POST /api/ingest/upload
 * Ingest a document from a file upload.
 * 
 * Form data:
 * - file: The HTML/XML file
 * - meta: JSON string with metadata (optional)
 */
router.post("/upload", upload.single("file"), controller.ingestUpload);

/**
 * GET /api/ingest/status
 * Get the status of the ingestion system.
 */
router.get("/status", async (_req, res) => {
  try {
    const [storeStats, vectorStats] = await Promise.all([
      documentStore.getStats(),
      vectorStore.getStats(),
    ]);

    res.json({
      success: true,
      data: {
        documentStore: {
          connected: documentStore.isConnected(),
          ...storeStats,
        },
        vectorStore: {
          ready: vectorStore.isReady(),
          ...vectorStats,
        },
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Failed to get status",
    });
  }
});

/**
 * GET /api/ingest/documents
 * List recently indexed documents.
 */
router.get("/documents", async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
    const documents = await documentStore.listParents(limit);

    res.json({
      success: true,
      data: documents.map((doc) => ({
        parentId: doc.parentId,
        sourceUrl: doc.sourceUrl,
        filename: doc.filename,
        createdAt: doc.createdAt,
        indexedAt: doc.indexedAt,
        profile: doc.profile,
        stats: doc.stats,
        meta: doc.meta,
      })),
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Failed to list documents",
    });
  }
});

export default router;

