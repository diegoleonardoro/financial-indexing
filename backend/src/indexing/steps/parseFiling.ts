// src/indexing/steps/parseFiling.ts
import * as cheerio from "cheerio";
import { logger } from "../../observability/logger.js";

export type ParsedChild = {
  id: string;
  parentId: string;
  kind: "chunk" | "table";
  sectionPath: string;
  order: number;
  text: string;
  anchors?: { nodeId?: string; tag?: string };
};

export type IxbrlFact = {
  id: string;
  parentId: string;
  name?: string;
  valueRaw: string;
  valueNum?: number;
  unit?: string;
  unitRef?: string;
  contextRef?: string;
  periodStart?: string;
  periodEnd?: string;
  instant?: string;
  entity?: string;
};

export type ParsedFiling = {
  docType: "filing" | "html" | "unknown";
  chunks: ParsedChild[];
  tables: ParsedChild[];
  facts: IxbrlFact[];
  hasIxbrl: boolean;
};

function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function parseNumberish(raw: string): number | undefined {
  const s = raw.trim();
  const neg = /^\(.*\)$/.test(s);
  const unwrapped = neg ? s.slice(1, -1) : s;
  const normalized = unwrapped.replace(/[$,]/g, "").trim();

  // Skip if contains letters (likely a word, not a number)
  if (/[a-zA-Z]/.test(normalized)) return undefined;
  if (!/^[-+]?\d+(\.\d+)?$/.test(normalized)) return undefined;

  const num = Number(normalized);
  if (!Number.isFinite(num)) return undefined;
  return neg ? -num : num;
}

type Context = {
  entity?: string;
  start?: string;
  end?: string;
  instant?: string;
};

/**
 * Parses an HTML/iXBRL filing into structured chunks, tables, and facts.
 * This is deterministic extraction, not LLM rewriting.
 */
export function parseFiling(
  requestId: string,
  parentId: string,
  rawHtml: string
): ParsedFiling {
  logger.debug({ requestId, parentId, htmlLength: rawHtml.length }, "Parsing filing");

  const $ = cheerio.load(rawHtml);

  // Detect iXBRL elements
  const ixSelectors = [
    "ix\\:nonFraction",
    "ix\\:nonNumeric",
    "ix\\\\:nonFraction",
    "ix\\\\:nonNumeric",
  ];
  const hasIxbrl = ixSelectors.some((s) => $(s).length > 0);
  const docType: ParsedFiling["docType"] = hasIxbrl ? "filing" : "html";

  logger.debug({ requestId, hasIxbrl, docType }, "Document type detected");

  // Parse XBRL contexts
  const contexts = new Map<string, Context>();
  $("xbrli\\:context, xbrli\\\\:context").each((_, el) => {
    const id = $(el).attr("id");
    if (!id) return;

    const entity = clean($(el).find("xbrli\\:identifier, xbrli\\\\:identifier").text());
    const start = clean($(el).find("xbrli\\:startDate, xbrli\\\\:startDate").text());
    const end = clean($(el).find("xbrli\\:endDate, xbrli\\\\:endDate").text());
    const instant = clean($(el).find("xbrli\\:instant, xbrli\\\\:instant").text());

    contexts.set(id, {
      entity: entity || undefined,
      start: start || undefined,
      end: end || undefined,
      instant: instant || undefined,
    });
  });

  // Parse XBRL units
  const units = new Map<string, string>();
  $("xbrli\\:unit, xbrli\\\\:unit").each((_, el) => {
    const id = $(el).attr("id");
    if (!id) return;
    const measure = clean($(el).find("xbrli\\:measure, xbrli\\\\:measure").first().text());
    if (measure) units.set(id, measure);
  });

  // Track document structure
  let currentH1 = "Filing";
  let currentH2 = "";
  let currentH3 = "";
  let order = 0;

  const getSectionPath = () =>
    [currentH1, currentH2, currentH3].filter(Boolean).join(" > ");

  const chunks: ParsedChild[] = [];
  const tables: ParsedChild[] = [];

  // Walk the document structure
  $("h1, h2, h3, p, div, table").each((_, el) => {
    const tag = (el.tagName || "").toLowerCase();

    // Update section tracking on headings
    if (tag === "h1") {
      const t = clean($(el).text());
      if (t) {
        currentH1 = t;
        currentH2 = "";
        currentH3 = "";
      }
      return;
    }
    if (tag === "h2") {
      const t = clean($(el).text());
      if (t) {
        currentH2 = t;
        currentH3 = "";
      }
      return;
    }
    if (tag === "h3") {
      const t = clean($(el).text());
      if (t) currentH3 = t;
      return;
    }

    // Extract tables
    if (tag === "table") {
      const rows: string[] = [];
      $(el)
        .find("tr")
        .each((_, tr) => {
          const cells: string[] = [];
          $(tr)
            .find("th, td")
            .each((_, td) => {
              const cellText = clean($(td).text());
              if (cellText) cells.push(cellText);
            });
          if (cells.length) rows.push(cells.join(" | "));
        });

      const tableText = clean(rows.join("\n"));
      if (tableText && tableText.length > 20) {
        tables.push({
          id: crypto.randomUUID(),
          parentId,
          kind: "table",
          sectionPath: getSectionPath(),
          order: order++,
          text: tableText,
          anchors: { nodeId: $(el).attr("id") || undefined, tag: "table" },
        });
      }
      return;
    }

    // Skip divs that contain other structural elements
    if (tag === "div") {
      if ($(el).find("p, table, h1, h2, h3").length > 0) return;
    }

    // Extract text content
    const text = clean($(el).text());
    if (!text || text.length < 20) return;

    chunks.push({
      id: crypto.randomUUID(),
      parentId,
      kind: "chunk",
      sectionPath: getSectionPath(),
      order: order++,
      text,
      anchors: { nodeId: $(el).attr("id") || undefined, tag },
    });
  });

  // Extract iXBRL facts
  const facts: IxbrlFact[] = [];
  for (const sel of ixSelectors) {
    $(sel).each((_, el) => {
      const $el = $(el);
      const valueRaw = clean($el.text());
      if (!valueRaw) return;

      const name = $el.attr("name") || undefined;
      const contextRef = $el.attr("contextRef") || undefined;
      const unitRef = $el.attr("unitRef") || undefined;

      const ctx = contextRef ? contexts.get(contextRef) : undefined;
      const unit = unitRef ? units.get(unitRef) || unitRef : undefined;

      facts.push({
        id: crypto.randomUUID(),
        parentId,
        name,
        valueRaw,
        valueNum: parseNumberish(valueRaw),
        unit,
        unitRef,
        contextRef,
        periodStart: ctx?.start,
        periodEnd: ctx?.end,
        instant: ctx?.instant,
        entity: ctx?.entity,
      });
    });

    // Stop after first selector that finds facts
    if (facts.length) break;
  }

  logger.info(
    {
      requestId,
      parentId,
      docType,
      hasIxbrl,
      chunks: chunks.length,
      tables: tables.length,
      facts: facts.length,
    },
    "Filing parsed successfully"
  );

  return { docType, chunks, tables, facts, hasIxbrl };
}

