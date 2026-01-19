// src/indexing/strategies/multivector.ts
import { clip } from "../../utils/clip.js";
import { retry } from "../../utils/retry.js";
import { logger } from "../../observability/logger.js";
import type { DocumentStore, ChildRecord } from "../../storage/documentStore.js";
import type { LlmProvider } from "../../llm/llmProvider.js";

/**
 * MultiVector creates two new child types: summary and hint.
 * These are not "truth" - they're handles to help retrieval land
 * in the right neighborhood.
 * 
 * For each section of the document, we create:
 * - A summary: compact, faithful representation
 * - A hint: one sentence listing key topics and terms
 */
export async function runMultivector(args: {
  requestId: string;
  parentId: string;
  store: DocumentStore;
  llm: LlmProvider;
}): Promise<ChildRecord[]> {
  const { requestId, parentId, store, llm } = args;

  logger.info({ requestId, parentId }, "Running MultiVector enrichment");

  // Get original chunks and tables
  const base = await store.listChildren(parentId, ["chunk", "table"]);

  if (base.length === 0) {
    logger.warn({ requestId, parentId }, "No base children found for MultiVector");
    return [];
  }

  // Group by section
  const bySection = new Map<string, ChildRecord[]>();
  for (const child of base) {
    const arr = bySection.get(child.sectionPath) ?? [];
    arr.push(child);
    bySection.set(child.sectionPath, arr);
  }

  const artifacts: ChildRecord[] = [];

  for (const [sectionPath, items] of bySection) {
    // Stitch section content together
    const stitched = clip(
      items
        .sort((a, b) => a.order - b.order)
        .map((x) => x.text)
        .join("\n\n"),
      12000 // Max chars for LLM context
    );

    // Skip very short sections
    if (stitched.length < 100) continue;

    try {
      // Generate summary
      const summary = await retry(
        () => llm.summarizeSection(sectionPath, stitched),
        { requestId, label: "multivector.summary" }
      );

      if (summary && summary.length > 0) {
        artifacts.push({
          id: crypto.randomUUID(),
          parentId,
          kind: "summary",
          sectionPath,
          order: items[0]?.order ?? 0,
          text: summary,
        });
      }

      // Generate hint
      const hint = await retry(
        () => llm.makeHint(sectionPath, stitched),
        { requestId, label: "multivector.hint" }
      );

      if (hint && hint.length > 0) {
        artifacts.push({
          id: crypto.randomUUID(),
          parentId,
          kind: "hint",
          sectionPath,
          order: items[0]?.order ?? 0,
          text: hint,
        });
      }
    } catch (err) {
      logger.error(
        { requestId, parentId, sectionPath, err },
        "Failed to generate MultiVector artifacts for section"
      );
      // Continue with other sections
    }
  }

  logger.info(
    { requestId, parentId, artifacts: artifacts.length, sections: bySection.size },
    "MultiVector enrichment complete"
  );

  return artifacts;
}

