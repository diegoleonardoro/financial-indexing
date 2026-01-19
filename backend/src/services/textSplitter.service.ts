import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { Document } from "@langchain/core/documents";
import { config } from "../config/environment.js";

export interface SplitterOptions {
  chunkSize?: number;
  chunkOverlap?: number;
}

/**
 * Service responsible for splitting documents into manageable chunks.
 * Uses RecursiveCharacterTextSplitter to maintain semantic coherence.
 */
export class TextSplitterService {
  private splitter: RecursiveCharacterTextSplitter;

  constructor(options: SplitterOptions = {}) {
    const chunkSize = options.chunkSize ?? config.chunkSize;
    const chunkOverlap = options.chunkOverlap ?? config.chunkOverlap;

    this.splitter = new RecursiveCharacterTextSplitter({
      chunkSize,
      chunkOverlap,
      // Default separators in order of priority:
      // 1. Paragraph separator: \n\n
      // 2. Line separator: \n
      // 3. Word separator: space
      separators: ["\n\n", "\n", " ", ""],
    });
  }

  /**
   * Splits an array of documents into smaller chunks.
   * Each chunk maintains semantic coherence and includes position metadata.
   * 
   * @param documents - Array of documents to split
   * @returns Array of chunked documents with enriched metadata
   */
  async splitDocuments(documents: Document[]): Promise<Document[]> {
    console.log("\n✂️  [DEBUG - TextSplitter] ==================================");
    console.log(`   📄 Input documents: ${documents.length}`);
    
    const totalInputChars = documents.reduce((sum, doc) => sum + doc.pageContent.length, 0);
    console.log(`   📏 Total input characters: ${totalInputChars}`);
    console.log(`   ⚙️  Chunk size config: ${config.chunkSize}`);
    console.log(`   ⚙️  Chunk overlap config: ${config.chunkOverlap}`);
    
    console.log(`   ⏳ Splitting documents...`);
    const startTime = Date.now();
    const chunks = await this.splitter.splitDocuments(documents);
    const splitTime = Date.now() - startTime;
    
    console.log(`   ✅ Splitting completed in ${splitTime}ms`);
    console.log(`   📊 Total chunks created: ${chunks.length}`);
    
    // Log chunk statistics
    const chunkSizes = chunks.map(c => c.pageContent.length);
    const avgChunkSize = Math.round(chunkSizes.reduce((a, b) => a + b, 0) / chunkSizes.length);
    const minChunkSize = Math.min(...chunkSizes);
    const maxChunkSize = Math.max(...chunkSizes);
    
    console.log(`   📈 Chunk size stats:`);
    console.log(`      - Average: ${avgChunkSize} chars`);
    console.log(`      - Min: ${minChunkSize} chars`);
    console.log(`      - Max: ${maxChunkSize} chars`);
    
    // Log first 3 chunk previews
    console.log(`   📝 First ${Math.min(3, chunks.length)} chunk previews:`);
    chunks.slice(0, 3).forEach((chunk, index) => {
      const preview = chunk.pageContent.substring(0, 100).replace(/\n/g, "\\n");
      console.log(`      Chunk ${index}: "${preview}..." (${chunk.pageContent.length} chars)`);
    });

    // Enrich chunks with position metadata
    const enrichedChunks = chunks.map((chunk, index) => ({
      ...chunk,
      metadata: {
        ...chunk.metadata,
        chunkIndex: index,
        totalChunks: chunks.length,
        chunkSize: chunk.pageContent.length,
        splitAt: new Date().toISOString(),
      },
    }));
    
    console.log(`   🏷️  Added metadata to all chunks (chunkIndex, totalChunks, chunkSize)`);
    console.log("✂️  [DEBUG - TextSplitter] ==================================\n");
    
    return enrichedChunks;
  }

  /**
   * Splits a single text string into chunks.
   * Useful when you have raw text without Document wrapper.
   * 
   * @param text - Raw text to split
   * @returns Array of text chunks
   */
  async splitText(text: string): Promise<string[]> {
    return this.splitter.splitText(text);
  }

  /**
   * Creates a new splitter with custom options.
   * Useful for processing different types of content.
   */
  static withOptions(options: SplitterOptions): TextSplitterService {
    return new TextSplitterService(options);
  }

  /**
   * Creates a splitter optimized for code content.
   * Uses language-specific separators.
   */
  static forCode(language: string): TextSplitterService {
    const splitter = new TextSplitterService({
      chunkSize: 2000,
      chunkOverlap: 0, // Less overlap needed for structured code
    });

    // Override with language-specific splitter
    splitter.splitter = RecursiveCharacterTextSplitter.fromLanguage(
      language as Parameters<typeof RecursiveCharacterTextSplitter.fromLanguage>[0],
      {
        chunkSize: 2000,
        chunkOverlap: 0,
      }
    );

    return splitter;
  }
}

export const textSplitterService = new TextSplitterService();

