// src/indexing/strategies/raptor.ts
import { clip } from "../../utils/clip.js";
import { retry } from "../../utils/retry.js";
import { kmeansAssign } from "../steps/kmeans.js";
import { logger } from "../../observability/logger.js";
import type { DocumentStore, ChildRecord, IndexingPlan } from "../../storage/documentStore.js";
import type { EmbeddingProvider } from "../../llm/embeddingProvider.js";
import type { LlmProvider } from "../../llm/llmProvider.js";

/**
 * RAPTOR builds raptor_node records.
 * Each node summarizes a cluster and points to its childIds.
 * Nodes themselves get embedded if the plan enables RAPTOR.
 * 
 * This creates a hierarchical tree structure where:
 * - Leaf nodes are the original chunks
 * - Internal nodes are cluster summaries
 * - The tree depth is limited by maxDepth
 */
export async function runRaptor(args: {
  requestId: string;
  parentId: string;
  store: DocumentStore;
  embeddings: EmbeddingProvider;
  llm: LlmProvider;
  plan: IndexingPlan;
}): Promise<ChildRecord[]> {
  const { requestId, parentId, store, embeddings, llm, plan } = args;

  logger.info({ requestId, parentId, plan: plan.raptor }, "Running RAPTOR tree building");

  // Get original chunks (not tables - they're structured differently)
  const chunks = await store.listChildren(parentId, ["chunk"]);

  if (chunks.length < plan.raptor.targetClusters * 2) {
    logger.info(
      { requestId, parentId, chunks: chunks.length },
      "Not enough chunks for RAPTOR clustering"
    );
    return [];
  }

  // Group by section
  const bySection = new Map<string, ChildRecord[]>();
  for (const c of chunks) {
    const arr = bySection.get(c.sectionPath) ?? [];
    arr.push(c);
    bySection.set(c.sectionPath, arr);
  }

  const nodes: ChildRecord[] = [];

  for (const [sectionPath, items] of bySection) {
    // Check if this section is in the allow list
    const allowed = plan.raptor.allowSections.some((s) =>
      sectionPath.toLowerCase().includes(s.toLowerCase())
    );
    if (!allowed) continue;

    // Check section size
    const stitchedSection = items
      .sort((a, b) => a.order - b.order)
      .map((x) => x.text)
      .join("\n\n");
    const sectionTokens = Math.ceil(stitchedSection.length / 4);

    if (sectionTokens < plan.raptor.minSectionTokens) {
      logger.debug(
        { requestId, sectionPath, tokens: sectionTokens },
        "Section too small for RAPTOR"
      );
      continue;
    }

    logger.info(
      { requestId, sectionPath, items: items.length, tokens: sectionTokens },
      "Building RAPTOR tree for section"
    );

    // Build tree iteratively
    let currentIds = items.map((x) => x.id);
    let depth = 0;

    while (
      depth < plan.raptor.maxDepth &&
      currentIds.length >= plan.raptor.targetClusters * 2
    ) {
      // Get current level documents
      const docs = await store.getChildrenByIds(parentId, currentIds);
      const texts = docs.map((d) => clip(d.text, 4000));

      // Embed for clustering
      const vecs = await retry(
        () => embeddings.embedDocuments(texts),
        { requestId, label: "raptor.embed" }
      );

      // Determine number of clusters
      const k = Math.min(
        plan.raptor.targetClusters,
        Math.max(2, Math.floor(docs.length / 6))
      );

      // Cluster
      const assignment = kmeansAssign(vecs, k);

      // Group by cluster
      const grouped = new Map<number, ChildRecord[]>();
      for (let i = 0; i < docs.length; i++) {
        const cid = assignment[i];
        const arr = grouped.get(cid) ?? [];
        arr.push(docs[i]);
        grouped.set(cid, arr);
      }

      const nextLevel: string[] = [];

      // Create summary node for each cluster
      for (const [clusterId, groupDocs] of grouped) {
        if (groupDocs.length === 0) continue;

        const stitched = clip(
          groupDocs.map((d) => d.text).join("\n\n"),
          14000
        );

        try {
          const summary = await retry(
            () => llm.summarizeCluster(sectionPath, stitched),
            { requestId, label: "raptor.summarize" }
          );

          if (!summary || summary.length === 0) continue;

          const nodeId = crypto.randomUUID();

          nodes.push({
            id: nodeId,
            parentId,
            kind: "raptor_node",
            sectionPath: `${sectionPath} > RAPTOR(depth=${depth}, cluster=${clusterId})`,
            order: groupDocs[0]?.order ?? 0,
            text: summary,
            childIds: groupDocs.map((d) => d.id),
          });

          nextLevel.push(nodeId);
        } catch (err) {
          logger.error(
            { requestId, sectionPath, clusterId, err },
            "Failed to create RAPTOR node"
          );
        }
      }

      // Move to next level
      currentIds = nextLevel;
      depth += 1;

      logger.debug(
        { requestId, sectionPath, depth, nodes: nextLevel.length },
        "RAPTOR level complete"
      );
    }
  }

  logger.info(
    { requestId, parentId, totalNodes: nodes.length },
    "RAPTOR tree building complete"
  );

  return nodes;
}

