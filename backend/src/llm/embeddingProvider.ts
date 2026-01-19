// src/llm/embeddingProvider.ts
import { OpenAIEmbeddings } from "@langchain/openai";
import { env } from "../config/environment.js";

/**
 * EmbeddingProvider wraps OpenAI embeddings with consistent configuration.
 * Used by both the indexing pipeline and vector store operations.
 */
export class EmbeddingProvider {
  private model: OpenAIEmbeddings;

  constructor() {
    this.model = new OpenAIEmbeddings({
      openAIApiKey: env.OPENAI_API_KEY,
      modelName: env.OPENAI_EMBEDDING_MODEL,
      dimensions: env.EMBEDDING_DIMENSIONS,
      batchSize: env.EMBED_BATCH_SIZE,
    });
  }

  /**
   * Embeds multiple documents (text strings) in a batch.
   */
  async embedDocuments(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    return this.model.embedDocuments(texts);
  }

  /**
   * Embeds a single query text.
   */
  async embedQuery(text: string): Promise<number[]> {
    return this.model.embedQuery(text);
  }

  /**
   * Returns the underlying OpenAI embeddings model.
   * Useful for LangChain vector store integrations.
   */
  getModel(): OpenAIEmbeddings {
    return this.model;
  }

  /**
   * Gets the configured embedding dimension.
   */
  getDimension(): number {
    return env.EMBEDDING_DIMENSIONS;
  }
}

// Singleton instance
export const embeddingProvider = new EmbeddingProvider();

