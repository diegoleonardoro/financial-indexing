// src/controllers/ingest.controller.ts
import type { Request, Response } from "express";
import { z } from "zod";
import { logger } from "../observability/logger.js";
import type { IndexingEngine } from "../indexing/indexing.engine.js";

/**
 * Metadata schema for filing documents.
 * These fields help with filtering and display.
 */
const MetaSchema = z
  .object({
    cik: z.string().optional(),
    ticker: z.string().optional(),
    companyName: z.string().optional(),
    formType: z.string().optional(),
    periodEnd: z.string().optional(),
    filingDate: z.string().optional(),
  })
  .partial();

/**
 * Schema for URL-based ingestion.
 */
const UrlSchema = z.object({
  url: z.string().url(),
  meta: MetaSchema.optional(),
});

/**
 * IngestController handles document ingestion requests.
 * It supports both URL-based ingestion (for SEC filings) and file uploads.
 */
export class IngestController {
  constructor(private engine: IndexingEngine) {}

  /**
   * POST /ingest/url
   * Ingest a document from a URL (e.g., SEC EDGAR filing).
   */
  ingestUrl = async (req: Request, res: Response): Promise<void> => {
    const parsed = UrlSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: "Invalid request body",
        details: parsed.error.flatten(),
      });
      return;
    }

    const requestId = req.header("x-request-id") ?? crypto.randomUUID();

    logger.info({ requestId, url: parsed.data.url }, "Ingest URL request received");

    try {
      const result = await this.engine.indexFromUrl({
        requestId,
        url: parsed.data.url,
        meta: parsed.data.meta,
      });

      res.json({
        success: true,
        data: {
          parentId: result.parentId,
          deduped: result.deduped,
          profile: result.profile,
          plan: {
            multivector: result.plan.multivector.enabled,
            raptor: result.plan.raptor.enabled,
            embedKinds: result.plan.embed.kinds,
          },
          stats: result.stats,
        },
      });
    } catch (error) {
      logger.error({ requestId, error }, "URL ingestion failed");

      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : "Failed to ingest URL",
      });
    }
  };

  /**
   * POST /ingest/upload
   * Ingest a document from a file upload.
   */
  ingestUpload = async (req: Request, res: Response): Promise<void> => {
    const requestId = req.header("x-request-id") ?? crypto.randomUUID();

    // Parse metadata from form field
    let meta = {};
    try {
      if (req.body?.meta) {
        const metaString = typeof req.body.meta === "string" ? req.body.meta : JSON.stringify(req.body.meta);
        const parsed = MetaSchema.safeParse(JSON.parse(metaString));
        if (parsed.success) {
          meta = parsed.data;
        }
      }
    } catch {
      // Ignore meta parsing errors
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({
        success: false,
        error: "Missing file upload",
      });
      return;
    }

    logger.info(
      { requestId, filename: file.originalname, mimetype: file.mimetype, size: file.size },
      "Ingest upload request received"
    );

    try {
      const result = await this.engine.indexFromUpload({
        requestId,
        file,
        meta,
      });

      res.json({
        success: true,
        data: {
          parentId: result.parentId,
          deduped: result.deduped,
          profile: result.profile,
          plan: {
            multivector: result.plan.multivector.enabled,
            raptor: result.plan.raptor.enabled,
            embedKinds: result.plan.embed.kinds,
          },
          stats: result.stats,
        },
      });
    } catch (error) {
      logger.error({ requestId, error }, "Upload ingestion failed");

      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : "Failed to ingest upload",
      });
    }
  };
}

