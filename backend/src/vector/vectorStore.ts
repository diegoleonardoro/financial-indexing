// src/vector/vectorStore.ts
import { Pinecone } from "@pinecone-database/pinecone";
import { PineconeStore } from "@langchain/pinecone";
import { Document } from "@langchain/core/documents";
import { env } from "../config/environment.js";
import { embeddingProvider, EmbeddingProvider } from "../llm/embeddingProvider.js";
import { logger } from "../observability/logger.js";

export interface VectorPoint {
  id: string;
  vector: number[];
  payload: Record<string, unknown>;
}

export interface VectorSearchResult {
  document: Document;
  score: number;
}

/**
 * VectorStore handles vector storage and retrieval using Pinecone.
 * Provides both low-level upsert operations and high-level search.
 */
export class VectorStore {
  private pinecone: Pinecone;
  private embeddings: EmbeddingProvider;
  private store: PineconeStore | null = null;
  private initialized = false;

  constructor(embeddingSvc: EmbeddingProvider = embeddingProvider) {
    this.pinecone = new Pinecone({
      apiKey: env.PINECONE_API_KEY,
    });
    this.embeddings = embeddingSvc;
  }

  /**
   * Ensures the Pinecone collection/index exists and is ready.
   */
  async ensureCollection(): Promise<void> {
    if (this.initialized) return;
    await this.initialize();
  }

  /**
   * Initializes the vector store connection.
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    const index = this.pinecone.Index(env.PINECONE_INDEX_NAME);

    this.store = await PineconeStore.fromExistingIndex(
      this.embeddings.getModel(),
      // Cast needed due to version mismatch between @pinecone-database/pinecone and @langchain/pinecone types
      { pineconeIndex: index as any }
    );

    this.initialized = true;
    logger.info({ index: env.PINECONE_INDEX_NAME }, "VectorStore initialized");
  }

  /**
   * Upserts vectors with their payloads directly to Pinecone.
   * Used by the new indexing pipeline for fine-grained control.
   */
  async upsert(points: VectorPoint[]): Promise<void> {
    if (!points.length) return;

    const index = this.pinecone.Index(env.PINECONE_INDEX_NAME);

    const vectors = points.map((p) => ({
      id: p.id,
      values: p.vector,
      metadata: p.payload as Record<string, string | number | boolean | string[]>,
    }));

    // Pinecone has batch limits, upsert in chunks of 100
    const batchSize = 100;
    for (let i = 0; i < vectors.length; i += batchSize) {
      const batch = vectors.slice(i, i + batchSize);
      await index.upsert(batch);
    }

    logger.debug({ count: points.length }, "Vectors upserted to Pinecone");
  }

  /**
   * Adds documents using LangChain's PineconeStore.
   * Handles embedding generation automatically.
   */
  async addDocuments(documents: Document[], ids?: string[]): Promise<string[]> {
    await this.ensureCollection();
    const store = this.store!;

    const documentIds = ids ?? documents.map(() => crypto.randomUUID());
    await store.addDocuments(documents, { ids: documentIds });

    return documentIds;
  }

  /**
   * Performs similarity search to find relevant documents.
   */
  async similaritySearch(query: string, k: number = 4): Promise<Document[]> {
    await this.ensureCollection();
    return this.store!.similaritySearch(query, k);
  }

  /**
   * Performs similarity search with relevance scores.
   */
  async similaritySearchWithScore(query: string, k: number = 4): Promise<VectorSearchResult[]> {
    await this.ensureCollection();
    const results = await this.store!.similaritySearchWithScore(query, k);

    return results.map(([document, score]) => ({
      document,
      score,
    }));
  }

  /**
   * Performs similarity search with metadata filter.
   */
  async similaritySearchWithFilter(
    query: string,
    k: number = 4,
    filter: Record<string, unknown> = {}
  ): Promise<Document[]> {
    await this.ensureCollection();
    return this.store!.similaritySearch(query, k, filter);
  }

  /**
   * Deletes vectors by their IDs.
   */
  async deleteByIds(ids: string[]): Promise<void> {
    if (!ids.length) return;
    const index = this.pinecone.Index(env.PINECONE_INDEX_NAME);
    await index.deleteMany(ids);
  }

  /**
   * Deletes all vectors for a specific document.
   */
  async deleteByParentId(parentId: string): Promise<void> {
    const index = this.pinecone.Index(env.PINECONE_INDEX_NAME);
    await index.deleteMany({ filter: { parentId } });
  }

  /**
   * Gets statistics about the vector store index.
   */
  async getStats(): Promise<{ totalVectors: number; dimension: number }> {
    const index = this.pinecone.Index(env.PINECONE_INDEX_NAME);
    const stats = await index.describeIndexStats();

    return {
      totalVectors: stats.totalRecordCount ?? 0,
      dimension: stats.dimension ?? env.EMBEDDING_DIMENSIONS,
    };
  }

  isReady(): boolean {
    return this.initialized;
  }
}

// Singleton instance
export const vectorStore = new VectorStore();

