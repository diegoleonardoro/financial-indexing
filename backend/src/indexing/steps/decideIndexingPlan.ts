// src/indexing/steps/decideIndexingPlan.ts
import { env } from "../../config/environment.js";
import type { DocumentProfile, IndexingPlan, ChildKind } from "../../storage/documentStore.js";

/**
 * Decides the indexing plan deterministically based on document profile.
 * This is the heart of the indexing strategy.
 * 
 * - MultiVector: Always enabled for filings (boosts recall without changing evidence)
 * - RAPTOR: Only enabled for long narratives (expensive but powerful)
 */
export function decideIndexingPlan(profile: DocumentProfile): IndexingPlan {
  // MultiVector is "default-on" for filings because it boosts recall
  const multivectorEnabled =
    env.flags.multivector && profile.docType === "filing";

  // RAPTOR is only worth it when the narrative is long enough
  const raptorEnabled =
    env.flags.raptor &&
    profile.docType === "filing" &&
    profile.longestSectionTokens >= env.RAPTOR_LONG_SECTION_TOKENS;

  // Embedding kinds are chosen deterministically from the plan
  // Originals are always embedded so we can cite/quote accurately later
  const kinds: ChildKind[] = ["chunk", "table"];

  if (multivectorEnabled) {
    kinds.push("summary", "hint");
  }

  if (raptorEnabled) {
    kinds.push("raptor_node");
  }

  return {
    multivector: { enabled: multivectorEnabled },
    raptor: {
      enabled: raptorEnabled,
      allowSections: [
        "MD&A",
        "Risk Factors",
        "Notes",
        "Item 7",
        "Item 1A",
        "Management's Discussion",
        "Financial Statements",
        "Business",
        "Item 1",
      ],
      minSectionTokens: env.RAPTOR_MIN_SECTION_TOKENS,
      maxDepth: env.RAPTOR_MAX_DEPTH,
      targetClusters: env.RAPTOR_TARGET_CLUSTERS,
    },
    embed: { kinds },
  };
}

