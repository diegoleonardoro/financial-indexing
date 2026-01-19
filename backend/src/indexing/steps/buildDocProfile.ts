// src/indexing/steps/buildDocProfile.ts
import type { ParsedFiling } from "./parseFiling.js";
import type { DocumentProfile } from "../../storage/documentStore.js";

/**
 * Measures the document deterministically.
 * No LLM. These numbers drive the indexing plan.
 */
export function buildDocProfile(parsed: ParsedFiling): DocumentProfile {
  // Combine all text content
  const allText = [...parsed.chunks, ...parsed.tables]
    .map((d) => d.text)
    .join("\n");
  const totalChars = allText.length;

  // Deterministic token estimate: ~4 chars/token (rough but stable)
  const totalTokensEst = Math.ceil(totalChars / 4);

  // Group chunks by sectionPath to find the longest section
  const bySection = new Map<string, number>();
  for (const c of parsed.chunks) {
    const cur = bySection.get(c.sectionPath) ?? 0;
    bySection.set(c.sectionPath, cur + Math.ceil(c.text.length / 4));
  }

  const sectionCount = bySection.size;
  const longestSectionTokens = Math.max(0, ...Array.from(bySection.values()));

  return {
    docType: parsed.docType,
    hasIxbrl: parsed.hasIxbrl,
    hasTables: parsed.tables.length > 0,
    totalChars,
    totalTokensEst,
    sectionCount,
    longestSectionTokens,
  };
}

