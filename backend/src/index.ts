import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { Pinecone } from "@pinecone-database/pinecone";
import { config, validateConfig } from "./config/environment.js";
import { documentProcessorService, vectorStoreService } from "./services/index.js";
import { documentStore } from "./storage/documentStore.js";
import { vectorStore } from "./vector/vectorStore.js";
import { logger } from "./observability/logger.js";
import routes from "./routes/index.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Validate environment configuration
try {
  validateConfig();
} catch (error) {
  console.error("❌ Configuration error:", error);
  process.exit(1);
}

const app = express();

// Security middleware
app.use(helmet({
  contentSecurityPolicy: false, // Allow for development
}));

// CORS middleware
app.use(cors({
  origin: process.env.NODE_ENV === "production" 
    ? process.env.ALLOWED_ORIGINS?.split(",") 
    : ["http://localhost:3000", "http://localhost:5173"],
  credentials: true,
}));

// Body parsing middleware
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, "..", "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Health check endpoint
app.get("/health", async (_req: Request, res: Response) => {
  const mongoConnected = documentStore.isConnected();
  const vectorReady = vectorStore.isReady();
  const legacyReady = documentProcessorService.isReady();

  res.json({
    status: mongoConnected && vectorReady ? "ok" : "degraded",
    timestamp: new Date().toISOString(),
    services: {
      mongodb: mongoConnected,
      vectorStore: vectorReady,
      legacyProcessor: legacyReady,
    },
  });
});

// API routes
app.use("/api", routes);

// Error handling middleware
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  logger.error({ err: err.message, stack: err.stack }, "Unhandled error");
  res.status(500).json({
    success: false,
    error: process.env.NODE_ENV === "production" 
      ? "Internal server error" 
      : err.message,
  });
});

// 404 handler
app.use((_req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    error: "Not found",
  });
});

// Initialize services and start server
async function startServer(): Promise<void> {
  try {
    console.log("\n🚀 Starting Financials Indexing Backend...\n");

    // Initialize MongoDB document store
    console.log("→ Connecting to MongoDB...");
    try {
      await documentStore.connect();
      console.log("✓ MongoDB connected\n");
    } catch (mongoErr) {
      console.log("⚠️  MongoDB connection failed (SEC filing features unavailable)");
      console.log(`   Error: ${mongoErr instanceof Error ? mongoErr.message : mongoErr}`);
      console.log("   Set MONGO_URI in .env to enable SEC filing indexing\n");
    }

    // Check Pinecone indexes
    console.log("🔍 Checking Pinecone indexes...");
    console.log(`   Looking for index: "${config.pineconeIndexName}"`);
    try {
      const pinecone = new Pinecone({ apiKey: config.pineconeApiKey });
      const indexes = await pinecone.listIndexes();
      console.log(`   📋 Available indexes in your account:`);
      if (indexes.indexes && indexes.indexes.length > 0) {
        indexes.indexes.forEach((idx) => {
          const match = idx.name === config.pineconeIndexName ? " ✅ (MATCH)" : "";
          console.log(`      - ${idx.name} (${idx.dimension}D, ${idx.metric})${match}`);
        });
      } else {
        console.log(`      ⚠️  NO INDEXES FOUND! You need to create one.`);
        console.log(`      👉 Go to https://app.pinecone.io/ and create an index named "${config.pineconeIndexName}" with ${config.embeddingDimensions} dimensions`);
      }
    } catch (e) {
      console.log(`   ❌ Failed to list indexes:`, e);
    }
    console.log("");

    // Initialize new vector store
    console.log("→ Initializing vector store...");
    await vectorStore.initialize();
    console.log("✓ Vector store ready\n");

    // Initialize legacy vector store service
    console.log("→ Initializing legacy Pinecone vector store...");
    await vectorStoreService.initialize();
    console.log("✓ Legacy vector store connected\n");

    // Initialize legacy document processor
    console.log("→ Initializing legacy document processor...");
    await documentProcessorService.initialize();
    console.log("✓ Legacy document processor ready\n");

    // Start Express server
    app.listen(config.port, () => {
      console.log("═══════════════════════════════════════════════════════════════");
      console.log(`  🎯 Server running on http://localhost:${config.port}`);
      console.log(`  📁 Environment: ${config.nodeEnv}`);
      console.log(`  🔧 MongoDB: ${documentStore.isConnected() ? "Connected" : "Not connected"}`);
      console.log(`  🔧 Pinecone: ${vectorStore.isReady() ? "Ready" : "Not ready"}`);
      console.log("═══════════════════════════════════════════════════════════════\n");
      console.log("Available endpoints:");
      console.log("");
      console.log("  📄 Legacy Document Processing:");
      console.log(`     POST /api/upload          - Upload single document (PDF, TXT, DOCX)`);
      console.log(`     POST /api/upload/batch    - Upload multiple documents`);
      console.log(`     GET  /api/upload/supported-types`);
      console.log("");
      console.log("  🏛️  SEC Filing Ingestion (NEW):");
      console.log(`     POST /api/ingest/url      - Ingest from SEC EDGAR URL`);
      console.log(`     POST /api/ingest/upload   - Ingest HTML/XML filing`);
      console.log(`     GET  /api/ingest/status   - System status`);
      console.log(`     GET  /api/ingest/documents - List indexed documents`);
      console.log("");
      console.log("  🔍 Search:");
      console.log(`     POST /api/search          - Search documents`);
      console.log(`     GET  /api/search/stats    - Vector store stats`);
      console.log("");
      console.log("  ❤️  Health:");
      console.log(`     GET  /health              - Health check`);
      console.log("");
    });
  } catch (error) {
    console.error("❌ Failed to start server:", error);
    process.exit(1);
  }
}

startServer();
