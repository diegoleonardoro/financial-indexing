// src/indexing/steps/embedAndUpsert.ts
import { env } from "../../config/environment.js";
import { clip } from "../../utils/clip.js";
import { retry } from "../../utils/retry.js";
import { logger } from "../../observability/logger.js";
import type { DocumentStore, IndexingPlan } from "../../storage/documentStore.js";
import type { EmbeddingProvider } from "../../llm/embeddingProvider.js";
import type { VectorStore } from "../../vector/vectorStore.js";

/**
 * Embeds the selected children in batches and upserts to the vector store
 * with payload metadata for filtering, tracing provenance, and auditing.
 * 
 * This is where "the document becomes perfectly embedded."
 */
export async function embedAndUpsert(args: {
  requestId: string;
  parentId: string;
  plan: IndexingPlan;
  store: DocumentStore;
  embeddings: EmbeddingProvider;
  vectors: VectorStore;
}): Promise<{ embedded: number; batches: number }> {
  const { requestId, parentId, plan, store, embeddings, vectors } = args;

  logger.info(
    { requestId, parentId, kinds: plan.embed.kinds },
    "Starting embed and upsert"
  );

  // Get all children that should be embedded according to the plan
  const children = await store.listChildrenForEmbedding(parentId, plan);

  if (children.length === 0) {
    logger.warn({ requestId, parentId }, "No children to embed");
    return { embedded: 0, batches: 0 };
  }

  const batchSize = env.EMBED_BATCH_SIZE;
  let batchCount = 0;
  let embeddedCount = 0;

  for (let i = 0; i < children.length; i += batchSize) {
    const batch = children.slice(i, i + batchSize);
    batchCount++;

    // Clip texts to prevent token overflow
    const texts = batch.map((c) => clip(c.text, 6000));

    logger.debug(
      { requestId, batch: batchCount, size: batch.length },
      "Embedding batch"
    );

    // Generate embeddings with retry
    const embs = await retry(
      () => embeddings.embedDocuments(texts),
      { requestId, label: "embed.batch" }
    );

    // Build vector points with metadata payload
    const points = batch.map((c, idx) => ({
      id: c.id,
      vector: embs[idx],
      payload: {
        parentId: c.parentId,
        doc_id: parentId,
        kind: c.kind,
        sectionPath: c.sectionPath,
        order: c.order,
        // Include text preview for debugging (truncated)
        textPreview: c.text.slice(0, 200),
      },
    }));

    // Upsert to vector store with retry
    await retry(
      () => vectors.upsert(points),
      { requestId, label: "vector.upsert" }
    );

    embeddedCount += batch.length;

    logger.debug(
      { requestId, batch: batchCount, embedded: embeddedCount },
      "Batch upserted"
    );
  }

  logger.info(
    { requestId, parentId, embedded: embeddedCount, batches: batchCount },
    "Embed and upsert complete"
  );

  return { embedded: embeddedCount, batches: batchCount };
}

