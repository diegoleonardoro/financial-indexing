import { Document } from "@langchain/core/documents";
import { v4 as uuidv4 } from "uuid";
import { documentLoaderService, DocumentLoaderService } from "./documentLoader.service.js";
import { textSplitterService, TextSplitterService } from "./textSplitter.service.js";
import { embeddingService, EmbeddingService } from "./embedding.service.js";
import { vectorStoreService, VectorStoreService } from "./vectorStore.service.js";
import type { UploadResult } from "../types/document.js";

export interface ProcessingOptions {
  chunkSize?: number;
  chunkOverlap?: number;
  generateIds?: boolean;
}

export interface ProcessingResult {
  documentId: string;
  filename: string;
  originalDocuments: Document[];
  chunks: Document[];
  chunksCount: number;
  embeddingsStored: boolean;
}

/**
 * Orchestrates the complete document processing pipeline:
 * 1. Load document and extract text
 * 2. Split into semantic chunks
 * 3. Generate embeddings
 * 4. Store in vector database
 */
export class DocumentProcessorService {
  private loaderService: DocumentLoaderService;
  private splitterService: TextSplitterService;
  private embeddingService: EmbeddingService;
  private vectorStore: VectorStoreService;
  private initialized: boolean = false;

  constructor(
    loaderSvc: DocumentLoaderService = documentLoaderService,
    splitterSvc: TextSplitterService = textSplitterService,
    embeddingSvc: EmbeddingService = embeddingService,
    vectorStoreSvc: VectorStoreService = vectorStoreService
  ) {
    this.loaderService = loaderSvc;
    this.splitterService = splitterSvc;
    this.embeddingService = embeddingSvc;
    this.vectorStore = vectorStoreSvc;
  }

  /**
   * Initializes all required services.
   * Must be called before processing documents.
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    await this.vectorStore.initialize();
    this.initialized = true;
    console.log("✓ Document processor initialized");
  }

  /**
   * Processes a single document through the complete pipeline.
   * 
   * @param filePath - Path to the document file
   * @param options - Optional processing configuration
   * @returns Processing result with details about chunks and storage
   */
  async processDocument(
    filePath: string,
    options: ProcessingOptions = {}
  ): Promise<ProcessingResult> {
    const pipelineStartTime = Date.now();
    
    console.log("\n");
    console.log("╔══════════════════════════════════════════════════════════════╗");
    console.log("║           🚀 DOCUMENT PROCESSING PIPELINE START              ║");
    console.log("╚══════════════════════════════════════════════════════════════╝");
    console.log(`⏰ Started at: ${new Date().toISOString()}`);
    console.log(`📁 File: ${filePath}`);
    console.log(`⚙️  Options: ${JSON.stringify(options)}`);
    
    if (!this.initialized) {
      console.log("❌ ERROR: Document processor not initialized!");
      throw new Error("Document processor not initialized. Call initialize() first.");
    }
    console.log("✅ Processor initialized");

    const documentId = uuidv4();
    console.log(`🆔 Generated Document ID: ${documentId}`);

    // ========== STEP 1: Load Document ==========
    console.log("\n┌──────────────────────────────────────────────────────────────┐");
    console.log("│ STEP 1/4: LOADING DOCUMENT                                   │");
    console.log("└──────────────────────────────────────────────────────────────┘");
    const loadStartTime = Date.now();
    const documents = await this.loaderService.loadDocument(filePath);
    const loadTime = Date.now() - loadStartTime;
    console.log(`⏱️  Load time: ${loadTime}ms`);
    console.log(`📊 Loaded ${documents.length} document section(s)`);

    // ========== STEP 2: Split into Chunks ==========
    console.log("\n┌──────────────────────────────────────────────────────────────┐");
    console.log("│ STEP 2/4: SPLITTING INTO CHUNKS                              │");
    console.log("└──────────────────────────────────────────────────────────────┘");
    const splitStartTime = Date.now();
    const splitter = options.chunkSize
      ? TextSplitterService.withOptions({
          chunkSize: options.chunkSize,
          chunkOverlap: options.chunkOverlap,
        })
      : this.splitterService;

    const chunks = await splitter.splitDocuments(documents);
    const splitTime = Date.now() - splitStartTime;
    console.log(`⏱️  Split time: ${splitTime}ms`);

    // ========== STEP 3: Enrich Metadata ==========
    console.log("\n┌──────────────────────────────────────────────────────────────┐");
    console.log("│ STEP 3/4: ENRICHING CHUNK METADATA                           │");
    console.log("└──────────────────────────────────────────────────────────────┘");
    const enrichedChunks = chunks.map((chunk, index) => ({
      ...chunk,
      metadata: {
        ...chunk.metadata,
        documentId,
        chunkIndex: index,
        totalChunks: chunks.length,
        processedAt: new Date().toISOString(),
      },
    }));
    console.log(`🏷️  Enriched ${enrichedChunks.length} chunks with documentId and position metadata`);

    // ========== STEP 4: Generate Embeddings & Store ==========
    console.log("\n┌──────────────────────────────────────────────────────────────┐");
    console.log("│ STEP 4/4: GENERATING EMBEDDINGS & STORING IN PINECONE        │");
    console.log("└──────────────────────────────────────────────────────────────┘");
    const embedStartTime = Date.now();
    const ids = options.generateIds
      ? enrichedChunks.map((_, i) => `${documentId}-chunk-${i}`)
      : undefined;

    await this.vectorStore.addDocuments(enrichedChunks, ids);
    const embedTime = Date.now() - embedStartTime;
    console.log(`⏱️  Embed + Store time: ${embedTime}ms`);

    const totalTime = Date.now() - pipelineStartTime;
    
    // ========== SUMMARY ==========
    console.log("\n╔══════════════════════════════════════════════════════════════╗");
    console.log("║           ✅ PIPELINE COMPLETE - SUMMARY                     ║");
    console.log("╠══════════════════════════════════════════════════════════════╣");
    console.log(`║ 📁 Filename:        ${(documents[0]?.metadata?.filename ?? "unknown").padEnd(38)}║`);
    console.log(`║ 🆔 Document ID:     ${documentId.padEnd(38)}║`);
    console.log(`║ 📊 Chunks created:  ${String(enrichedChunks.length).padEnd(38)}║`);
    console.log(`║ ✅ Stored:          ${String(true).padEnd(38)}║`);
    console.log("╠══════════════════════════════════════════════════════════════╣");
    console.log("║ ⏱️  TIMING BREAKDOWN                                          ║");
    console.log(`║    Load:            ${String(loadTime + "ms").padEnd(38)}║`);
    console.log(`║    Split:           ${String(splitTime + "ms").padEnd(38)}║`);
    console.log(`║    Embed + Store:   ${String(embedTime + "ms").padEnd(38)}║`);
    console.log(`║    TOTAL:           ${String(totalTime + "ms").padEnd(38)}║`);
    console.log("╚══════════════════════════════════════════════════════════════╝\n");

    return {
      documentId,
      filename: documents[0]?.metadata?.filename ?? "unknown",
      originalDocuments: documents,
      chunks: enrichedChunks,
      chunksCount: enrichedChunks.length,
      embeddingsStored: true,
    };
  }

  /**
   * Processes multiple documents in sequence.
   * 
   * @param filePaths - Array of file paths to process
   * @param options - Optional processing configuration
   * @returns Array of processing results
   */
  async processDocuments(
    filePaths: string[],
    options: ProcessingOptions = {}
  ): Promise<ProcessingResult[]> {
    const results: ProcessingResult[] = [];

    for (const filePath of filePaths) {
      try {
        const result = await this.processDocument(filePath, options);
        results.push(result);
      } catch (error) {
        console.error(`Failed to process ${filePath}:`, error);
        // Continue with other documents
      }
    }

    return results;
  }

  /**
   * Converts a processing result to an upload result for API responses.
   */
  static toUploadResult(result: ProcessingResult): UploadResult {
    return {
      filename: result.filename,
      documentId: result.documentId,
      chunksCreated: result.chunksCount,
      embeddingsStored: result.embeddingsStored,
      message: `Successfully processed ${result.filename} into ${result.chunksCount} chunks`,
    };
  }

  /**
   * Checks if the processor is ready to process documents.
   */
  isReady(): boolean {
    return this.initialized;
  }
}

export const documentProcessorService = new DocumentProcessorService();

