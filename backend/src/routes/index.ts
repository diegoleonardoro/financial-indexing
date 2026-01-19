import { Router } from "express";
import uploadRoutes from "./upload.routes.js";
import searchRoutes from "./search.routes.js";
import ingestRoutes from "./ingest.routes.js";

const router = Router();

// Legacy upload routes (file-based document processing)
router.use("/upload", uploadRoutes);

// Search routes
router.use("/search", searchRoutes);

// New ingest routes (SEC filings with URL support)
router.use("/ingest", ingestRoutes);

export default router;

