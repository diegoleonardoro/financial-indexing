import { OpenAIEmbeddings } from "@langchain/openai";
import { Document } from "@langchain/core/documents";
import { config } from "../config/environment.js";

export interface EmbeddingOptions {
  modelName?: string;
  batchSize?: number;
}

/**
 * Service responsible for generating vector embeddings from text.
 * Uses OpenAI's embedding models to convert text into numerical representations.
 */
export class EmbeddingService {
  private model: OpenAIEmbeddings;

  constructor(options: EmbeddingOptions = {}) {
    this.model = new OpenAIEmbeddings({
      openAIApiKey: config.openaiApiKey,
      modelName: options.modelName ?? "text-embedding-3-small",
      dimensions: 1024, 
      batchSize: options.batchSize ?? 512, // Process up to 512 texts at once
    });
  }

  /**
   * Generates embeddings for multiple text strings.
   * Batch processing is more efficient than one at a time.
   * 
   * @param texts - Array of text strings to embed
   * @returns Array of embedding vectors (arrays of numbers)
   */
  async embedTexts(texts: string[]): Promise<number[][]> {
    console.log("\n🧠 [DEBUG - EmbeddingService] ==============================");
    console.log(`   📊 Texts to embed: ${texts.length}`);
    
    if (texts.length === 0) {
      console.log(`   ⚠️  No texts provided, returning empty array`);
      console.log("🧠 [DEBUG - EmbeddingService] ==============================\n");
      return [];
    }
    
    const totalChars = texts.reduce((sum, t) => sum + t.length, 0);
    console.log(`   📏 Total characters to embed: ${totalChars}`);
    console.log(`   🤖 Model: text-embedding-ada-002`);
    console.log(`   📦 Batch size: 512`);
    
    console.log(`   ⏳ Generating embeddings via OpenAI API...`);
    const startTime = Date.now();
    const embeddings = await this.model.embedDocuments(texts);
    const embedTime = Date.now() - startTime;
    
    console.log(`   ✅ Embeddings generated in ${embedTime}ms`);
    console.log(`   📊 Embeddings returned: ${embeddings.length}`);
    console.log(`   📐 Vector dimension: ${embeddings[0]?.length || 0}`);
    
    // Log sample embedding values
    if (embeddings.length > 0) {
      const sample = embeddings[0].slice(0, 5).map(v => v.toFixed(6));
      console.log(`   🔢 First embedding sample (first 5 dims): [${sample.join(", ")}...]`);
    }
    
    console.log("🧠 [DEBUG - EmbeddingService] ==============================\n");
    return embeddings;
  }

  /**
   * Generates embedding for a single query text.
   * Optimized for search queries.
   * 
   * @param text - Query text to embed
   * @returns Single embedding vector
   */
  async embedQuery(text: string): Promise<number[]> {
    return this.model.embedQuery(text);
  }

  /**
   * Generates embeddings for Document objects.
   * Extracts pageContent from each document and embeds them.
   * 
   * @param documents - Array of Document objects
   * @returns Array of embedding vectors
   */
  async embedDocuments(documents: Document[]): Promise<number[][]> {
    const texts = documents.map((doc) => doc.pageContent);
    return this.embedTexts(texts);
  }

  /**
   * Returns the underlying OpenAI embeddings model.
   * Useful when integrating with LangChain vector stores.
   */
  getModel(): OpenAIEmbeddings {
    return this.model;
  }

  /**
   * Gets the dimension of the embedding vectors.
   * Using text-embedding-3-small with 1024 dimensions to match Pinecone.
   */
  static getEmbeddingDimension(): number {
    return 1024;
  }
}

export const embeddingService = new EmbeddingService();

