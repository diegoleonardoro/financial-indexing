import { Router, Request, Response } from "express";
import multer from "multer";
import path from "path";
import fs from "fs/promises";
import { documentProcessorService, DocumentProcessorService, DocumentLoaderService } from "../services/index.js";
import type { UploadResult } from "../types/document.js";

const router = Router();

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, "uploads/");
  },
  filename: (_req, file, cb) => {
    // Preserve original filename with timestamp prefix
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const ext = path.extname(file.originalname);
    const name = path.basename(file.originalname, ext);
    cb(null, `${name}-${uniqueSuffix}${ext}`);
  },
});

// File filter to only accept supported document types
const fileFilter = (
  _req: Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const supportedExtensions = DocumentLoaderService.getSupportedExtensions();

  if (supportedExtensions.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error(`Unsupported file type: ${ext}. Supported: ${supportedExtensions.join(", ")}`));
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB max file size
  },
});

/**
 * POST /api/upload
 * Upload a single document for processing
 */
router.post("/", upload.single("document"), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      res.status(400).json({
        success: false,
        error: "No file uploaded",
      });
      return;
    }

    const filePath = req.file.path;

    // Process the document
    const result = await documentProcessorService.processDocument(filePath);
    const uploadResult = DocumentProcessorService.toUploadResult(result);

    // Clean up the uploaded file after processing
    await fs.unlink(filePath).catch(console.error);

    res.json({
      success: true,
      data: uploadResult,
    });
  } catch (error) {
    console.error("Upload error:", error);

    // Clean up file on error
    if (req.file) {
      await fs.unlink(req.file.path).catch(() => {});
    }

    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Failed to process document",
    });
  }
});

/**
 * POST /api/upload/batch
 * Upload multiple documents for processing
 */
router.post("/batch", upload.array("documents", 10), async (req: Request, res: Response) => {
  try {
    const files = req.files as Express.Multer.File[];

    if (!files || files.length === 0) {
      res.status(400).json({
        success: false,
        error: "No files uploaded",
      });
      return;
    }

    const filePaths = files.map((f) => f.path);
    const results = await documentProcessorService.processDocuments(filePaths);

    const uploadResults: UploadResult[] = results.map(
      DocumentProcessorService.toUploadResult
    );

    // Clean up uploaded files
    await Promise.all(
      filePaths.map((fp) => fs.unlink(fp).catch(() => {}))
    );

    res.json({
      success: true,
      data: {
        processed: uploadResults.length,
        results: uploadResults,
      },
    });
  } catch (error) {
    console.error("Batch upload error:", error);

    // Clean up files on error
    const files = req.files as Express.Multer.File[];
    if (files) {
      await Promise.all(
        files.map((f) => fs.unlink(f.path).catch(() => {}))
      );
    }

    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Failed to process documents",
    });
  }
});

/**
 * GET /api/upload/supported-types
 * Get list of supported file types
 */
router.get("/supported-types", (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      extensions: DocumentLoaderService.getSupportedExtensions(),
      maxFileSize: "50MB",
      maxBatchSize: 10,
    },
  });
});

export default router;

