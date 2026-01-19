// src/indexing/indexing.engine.ts
import { sha256 } from "../crypto/sha256.js";
import { logger } from "../observability/logger.js";
import type { DocumentStore, ParentRecord } from "../storage/documentStore.js";
import type { VectorStore } from "../vector/vectorStore.js";
import type { EmbeddingProvider } from "../llm/embeddingProvider.js";
import type { LlmProvider } from "../llm/llmProvider.js";

import { fetchFromUrl, fetchFromUpload, parseSecEdgarUrl } from "./steps/fetchSource.js";
import { parseFiling, type ParsedFiling } from "./steps/parseFiling.js";
import { buildDocProfile } from "./steps/buildDocProfile.js";
import { decideIndexingPlan } from "./steps/decideIndexingPlan.js";
import { runMultivector } from "./strategies/multivector.js";
import { runRaptor } from "./strategies/raptor.js";
import { embedAndUpsert } from "./steps/embedAndUpsert.js";

export type IndexingMeta = {
  cik?: string;
  ticker?: string;
  companyName?: string;
  formType?: string;
  periodEnd?: string;
  filingDate?: string;
};

export type IndexingResult = {
  parentId: string;
  deduped: boolean;
  plan: ParentRecord["indexingPlan"];
  profile: ParentRecord["profile"];
  stats: ParentRecord["stats"];
};

/**
 * IndexingEngine is the conductor.
 * It calls every step in order and guarantees that every decision is explainable.
 * 
 * The indexing ceremony:
 * 1. Fetch content (URL or upload)
 * 2. Fingerprint for deduplication
 * 3. Parse into chunks, tables, facts
 * 4. Measure document profile
 * 5. Decide indexing plan deterministically
 * 6. Run enrichment strategies (MultiVector, RAPTOR)
 * 7. Embed and upsert to vector store
 */
export class IndexingEngine {
  constructor(
    private store: DocumentStore,
    private vectors: VectorStore,
    private embeddings: EmbeddingProvider,
    private llm: LlmProvider
  ) {}

  /**
   * Index a document from a URL (e.g., SEC EDGAR filing).
   */
  async indexFromUrl(args: {
    requestId: string;
    url: string;
    meta?: IndexingMeta;
  }): Promise<IndexingResult> {
    const { requestId, url, meta = {} } = args;

    logger.info({ requestId, url }, "Starting URL indexing");

    // Extract metadata hints from SEC URL if applicable
    const urlMeta = parseSecEdgarUrl(url);
    const mergedMeta = { ...urlMeta, ...meta };

    // Fetch content
    const raw = await fetchFromUrl(requestId, url);

    return this.indexRaw(requestId, {
      raw,
      sourceUrl: url,
      meta: mergedMeta,
    });
  }

  /**
   * Index a document from an uploaded file.
   */
  async indexFromUpload(args: {
    requestId: string;
    file: Express.Multer.File;
    meta?: IndexingMeta;
  }): Promise<IndexingResult> {
    const { requestId, file, meta = {} } = args;

    logger.info(
      { requestId, filename: file.originalname, mimetype: file.mimetype },
      "Starting upload indexing"
    );

    // Extract content
    const raw = await fetchFromUpload(requestId, file);

    return this.indexRaw(requestId, {
      raw,
      filename: file.originalname,
      meta,
    });
  }

  /**
   * Core indexing logic that processes raw content.
   */
  private async indexRaw(
    requestId: string,
    input: {
      raw: string;
      sourceUrl?: string;
      filename?: string;
      meta: IndexingMeta;
    }
  ): Promise<IndexingResult> {
    // Fingerprint for deduplication
    const contentHash = sha256(input.raw);

    logger.debug({ requestId, contentHash }, "Content fingerprinted");

    // Check for existing document
    const existing = await this.store.findParentByHash(contentHash);
    if (existing) {
      logger.info({ requestId, parentId: existing.parentId }, "Dedupe hit - document already indexed");
      return {
        parentId: existing.parentId,
        deduped: true,
        plan: existing.indexingPlan,
        profile: existing.profile,
        stats: existing.stats,
      };
    }

    const parentId = crypto.randomUUID();
    logger.info({ requestId, parentId }, "New document - starting indexing pipeline");

    // Step 1: Parse the document deterministically
    /**
     * 
     * returns:
       {
          docType: "filing" | "html" | "unknown",  // Document type detected
          chunks: ParsedChild[],                    // Array of text chunks
          tables: ParsedChild[],                    // Array of extracted tables
          facts: IxbrlFact[],                       // Array of iXBRL facts
          hasIxbrl: boolean                         // Whether iXBRL was detected
        }
     */
    const parsed = parseFiling(requestId, parentId, input.raw);



    // Step 2: Measure document profile
    /**
     * 
     * returns:
     {
        docType: "filing" | "html" | "unknown",  // Document type
        hasIxbrl: boolean,                        // Whether iXBRL tags found
        hasTables: boolean,                       // Whether tables were extracted
        totalChars: number,                       // Total character count
        totalTokensEst: number,                   // Estimated token count (~chars/4)
        sectionCount: number,                     // Number of unique sections
        longestSectionTokens: number              // Token count of longest section
      }
     * 
     */
    const profile = buildDocProfile(parsed);



    // Step 3: Decide indexing plan deterministically
    /**
     * 
     * returns:
     * 
     * {
        multivector: { enabled: boolean },
        raptor: { enabled: boolean, allowSections: string[], minSectionTokens: number, maxDepth: number, targetClusters: number },
        embed: { kinds: ChildKind[] }
      }
     */
    const plan = decideIndexingPlan(profile);

    logger.info(
      { requestId, parentId, profile, plan },
      "Indexing plan decided"
    );

    // Step 4: Ensure vector store is ready
    await this.vectors.ensureCollection();

    // Step 5: Persist parent record immediately (even if later steps fail)
    const stats = {
      chunks: parsed.chunks.length,
      tables: parsed.tables.length,
      facts: parsed.facts.length,
    };

    await this.store.insertParent({
      parentId,
      sourceUrl: input.sourceUrl,
      filename: input.filename,
      contentHash,
      createdAt: new Date(),
      meta: input.meta as Record<string, string | undefined>,
      profile,
      indexingPlan: plan,
      stats,
    });

    // Step 6: Persist original evidence
    await this.store.insertChildren(parentId, [...parsed.chunks, ...parsed.tables]);
    await this.store.insertFacts(parentId, parsed.facts);

    logger.info(
      { requestId, parentId, chunks: parsed.chunks.length, tables: parsed.tables.length, facts: parsed.facts.length },
      "Original evidence persisted"
    );

    // Step 7: MultiVector enrichment (if enabled)
    if (plan.multivector.enabled) {
      logger.info({ requestId, parentId }, "Running MultiVector enrichment");
      const mv = await runMultivector({
        requestId,
        parentId,
        store: this.store,
        llm: this.llm,
      });
      await this.store.insertChildren(parentId, mv);
      logger.info({ requestId, parentId, artifacts: mv.length }, "MultiVector artifacts saved");
    }

    // Step 8: RAPTOR tree build (if enabled)
    if (plan.raptor.enabled) {
      logger.info({ requestId, parentId }, "Running RAPTOR tree building");
      const rn = await runRaptor({
        requestId,
        parentId,
        store: this.store,
        embeddings: this.embeddings,
        llm: this.llm,
        plan,
      });
      await this.store.insertChildren(parentId, rn);
      logger.info({ requestId, parentId, nodes: rn.length }, "RAPTOR nodes saved");
    }

    // Step 9: Embed + upsert everything specified by plan.embed.kinds
    const embedResult = await embedAndUpsert({
      requestId,
      parentId,
      plan,
      store: this.store,
      embeddings: this.embeddings,
      vectors: this.vectors,
    });

    // Step 10: Mark as indexed
    await this.store.markIndexed(parentId, new Date());

    logger.info(
      { requestId, parentId, embedded: embedResult.embedded, batches: embedResult.batches },
      "Document indexing complete"
    );

    return {
      parentId,
      deduped: false,
      plan,
      profile,
      stats,
    };
  }
}

