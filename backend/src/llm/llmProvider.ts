// src/llm/llmProvider.ts
import { ChatOpenAI } from "@langchain/openai";
import { env } from "../config/environment.js";

/**
 * LlmProvider for summaries/hints.
 * It's intentionally narrow: deterministic prompts, strict rules.
 */
export class LlmProvider {
  private model: ChatOpenAI;

  constructor() {
    this.model = new ChatOpenAI({
      openAIApiKey: env.OPENAI_API_KEY,
      modelName: env.OPENAI_CHAT_MODEL,
      temperature: 0, // Deterministic outputs
    });
  }

  /**
   * Summarizes a section of a filing.
   * Preserves accounting meaning without inventing numbers.
   */
  async summarizeSection(sectionPath: string, text: string): Promise<string> {
    const prompt = [
      "You are summarizing a section of a public-company filing.",
      "Rules:",
      "- Preserve accounting meaning and named terms.",
      "- Never invent numbers. If you mention a number, it must appear verbatim in the input.",
      "- Keep it compact, faithful, and retrieval-friendly.",
      "",
      `SECTION: ${sectionPath}`,
      "",
      "TEXT:",
      text,
    ].join("\n");

    const res = await this.model.invoke(prompt);
    return String(res.content).trim();
  }

  /**
   * Creates a retrieval hint for a filing section.
   * Lists key topics, accounting terms, and entities.
   */
  async makeHint(sectionPath: string, text: string): Promise<string> {
    const prompt = [
      "Write one sentence that acts like a retrieval hint for a filing section.",
      "Rules:",
      "- List key topics, accounting terms, and entities present in the input.",
      "- Do not introduce new facts or numbers.",
      "",
      `SECTION: ${sectionPath}`,
      "",
      "TEXT:",
      text,
    ].join("\n");

    const res = await this.model.invoke(prompt);
    return String(res.content).trim();
  }

  /**
   * Summarizes a cluster for RAPTOR tree building.
   * Acts as a navigation node, not a final answer.
   */
  async summarizeCluster(sectionPath: string, text: string): Promise<string> {
    const prompt = [
      "You are building a hierarchical retrieval tree for a long filing section.",
      "Write a summary that represents the cluster.",
      "Rules:",
      "- Preserve accounting meaning and named terms.",
      "- Never invent numbers. If you mention a number, it must appear verbatim in the input.",
      "- Write it as a navigation node, not as a final answer.",
      "",
      `SECTION: ${sectionPath}`,
      "",
      "CLUSTER TEXT:",
      text,
    ].join("\n");

    const res = await this.model.invoke(prompt);
    return String(res.content).trim();
  }
}

// Singleton instance
export const llmProvider = new LlmProvider();

