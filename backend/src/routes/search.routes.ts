import { Router, Request, Response } from "express";
import { vectorStoreService } from "../services/index.js";

const router = Router();

/**
 * POST /api/search
 * Search for similar documents
 */
router.post("/", async (req: Request, res: Response) => {
  try {
    const { query, limit = 4 } = req.body;

    if (!query || typeof query !== "string") {
      res.status(400).json({
        success: false,
        error: "Query is required and must be a string",
      });
      return;
    }

    const results = await vectorStoreService.similaritySearchWithScore(
      query,
      Math.min(limit, 20) // Cap at 20 results
    );

    res.json({
      success: true,
      data: {
        query,
        count: results.length,
        results: results.map((r) => ({
          content: r.document.pageContent,
          metadata: r.document.metadata,
          score: r.score,
        })),
      },
    });
  } catch (error) {
    console.error("Search error:", error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Search failed",
    });
  }
});

/**
 * GET /api/search/stats
 * Get vector store statistics
 */
router.get("/stats", async (_req: Request, res: Response) => {
  try {
    const stats = await vectorStoreService.getIndexStats();

    res.json({
      success: true,
      data: stats,
    });
  } catch (error) {
    console.error("Stats error:", error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Failed to get stats",
    });
  }
});

export default router;

