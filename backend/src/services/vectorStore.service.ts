import { Pinecone } from "@pinecone-database/pinecone";
import { PineconeStore } from "@langchain/pinecone";
import { Document } from "@langchain/core/documents";
import { v4 as uuidv4 } from "uuid";
import { config } from "../config/environment.js";
import { embeddingService, EmbeddingService } from "./embedding.service.js";

export interface VectorSearchResult {
  document: Document;
  score: number;
}

/**
 * Service responsible for storing and retrieving document embeddings.
 * Uses Pinecone as the vector database for efficient similarity search.
 */
export class VectorStoreService {
  private pinecone: Pinecone;
  private embeddingService: EmbeddingService;
  private store: PineconeStore | null = null;

  constructor(embeddingSvc: EmbeddingService = embeddingService) {
    this.pinecone = new Pinecone({
      apiKey: config.pineconeApiKey,
    });
    this.embeddingService = embeddingSvc;
  }

  /**
   * Initializes the vector store connection.
   * Must be called before performing any operations.
   */
  async initialize(): Promise<void> {
    const index = this.pinecone.Index(config.pineconeIndexName);

    this.store = await PineconeStore.fromExistingIndex(
      this.embeddingService.getModel(),
      // Cast needed due to version mismatch between @pinecone-database/pinecone and @langchain/pinecone types
      { pineconeIndex: index as any }
    );
  }

  /**
   * Ensures the store is initialized before operations
   */
  private ensureInitialized(): PineconeStore {
    if (!this.store) {
      throw new Error(
        "Vector store not initialized. Call initialize() first."
      );
    }
    return this.store;
  }

  /**
   * Adds documents to the vector store.
   * Generates embeddings and stores them with their metadata.
   * 
   * @param documents - Array of documents to store
   * @param ids - Optional array of IDs for the documents
   * @returns Array of IDs for the stored documents
   */
  async addDocuments(documents: Document[], ids?: string[]): Promise<string[]> {
    console.log("\n📊 [DEBUG - VectorStore] ===================================");
    console.log(`   📄 Documents to store: ${documents.length}`);
    
    const store = this.ensureInitialized();
    console.log(`   ✅ Store initialized and ready`);
    console.log(`   🗄️  Pinecone index: ${config.pineconeIndexName}`);

    // Generate IDs if not provided
    const documentIds = ids ?? documents.map(() => uuidv4());
    console.log(`   🔑 Generated ${documentIds.length} document IDs`);
    console.log(`   🔑 First 3 IDs: ${documentIds.slice(0, 3).join(", ")}...`);
    
    // Log metadata from first document
    if (documents.length > 0) {
      console.log(`   🏷️  Sample metadata from first doc:`, JSON.stringify(documents[0].metadata, null, 2).split('\n').map(l => `      ${l}`).join('\n'));
    }

    console.log(`   ⏳ Adding documents to Pinecone (this includes embedding generation)...`);
    const startTime = Date.now();
    
    // Add documents with their IDs
    await store.addDocuments(documents, { ids: documentIds });
    
    const storeTime = Date.now() - startTime;
    console.log(`   ✅ Documents stored in Pinecone in ${storeTime}ms`);
    console.log(`   📈 Vectors upserted: ${documentIds.length}`);
    
    console.log("📊 [DEBUG - VectorStore] ===================================\n");
    return documentIds;
  }

  /**
   * Performs similarity search to find relevant documents.
   * 
   * @param query - Search query text
   * @param k - Number of results to return (default: 4)
   * @returns Array of documents sorted by relevance
   */
  async similaritySearch(query: string, k: number = 4): Promise<Document[]> {
    const store = this.ensureInitialized();
    return store.similaritySearch(query, k);
  }

  /**
   * Performs similarity search with relevance scores.
   * 
   * @param query - Search query text
   * @param k - Number of results to return
   * @returns Array of documents with their similarity scores
   */
  async similaritySearchWithScore(
    query: string,
    k: number = 4
  ): Promise<VectorSearchResult[]> {
    const store = this.ensureInitialized();
    const results = await store.similaritySearchWithScore(query, k);

    return results.map(([document, score]) => ({
      document,
      score,
    }));
  }

  /**
   * Deletes documents from the vector store by their IDs.
   * 
   * @param ids - Array of document IDs to delete
   */
  async deleteDocuments(ids: string[]): Promise<void> {
    const index = this.pinecone.Index(config.pineconeIndexName);
    await index.deleteMany(ids);
  }

  /**
   * Gets statistics about the vector store index.
   */
  async getIndexStats(): Promise<{
    totalVectors: number;
    dimension: number;
  }> {
    const index = this.pinecone.Index(config.pineconeIndexName);
    const stats = await index.describeIndexStats();

    return {
      totalVectors: stats.totalRecordCount ?? 0,
      dimension: stats.dimension ?? 1536,
    };
  }
}

export const vectorStoreService = new VectorStoreService();

