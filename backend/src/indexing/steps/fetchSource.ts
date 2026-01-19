// src/indexing/steps/fetchSource.ts
import { retry } from "../../utils/retry.js";
import { logger } from "../../observability/logger.js";

/**
 * Fetches content from a URL with retry logic.
 * Used for SEC EDGAR filings and other web-hosted documents.
 */
export async function fetchFromUrl(requestId: string, url: string): Promise<string> {
  logger.info({ requestId, url }, "Fetching document from URL");

  return retry(
    async () => {
      const res = await fetch(url, {
        headers: {
          "user-agent": "FilingRAGBot/1.0 (respectful; indexing)",
          "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      });

      if (!res.ok) {
        throw new Error(`Fetch failed with status ${res.status}: ${res.statusText}`);
      }

      const text = await res.text();
      logger.debug({ requestId, url, contentLength: text.length }, "URL fetch successful");
      return text;
    },
    { requestId, label: "fetchFromUrl", tries: 3, baseMs: 500 }
  );
}

/**
 * Processes an uploaded file and extracts its content.
 * Supports text-based files (HTML, XML, plain text).
 */
export async function fetchFromUpload(
  _requestId: string,
  file: Express.Multer.File
): Promise<string> {
  const mime = file.mimetype.toLowerCase();

  // Handle text-based content directly
  if (
    mime.includes("text") ||
    mime.includes("html") ||
    mime.includes("xml") ||
    mime.includes("json")
  ) {
    return file.buffer.toString("utf-8");
  }

  // For other file types, we'd need specific extractors
  // This is where you'd add PDF parsing, etc.
  throw new Error(
    `Unsupported upload type: ${file.mimetype}. ` +
    `Supported: text/*, application/html, application/xml`
  );
}

/**
 * Validates that a URL looks like an SEC EDGAR filing URL.
 */
export function isSecEdgarUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === "www.sec.gov" ||
      parsed.hostname === "sec.gov" ||
      parsed.hostname.endsWith(".sec.gov")
    );
  } catch {
    return false;
  }
}

/**
 * Extracts metadata hints from an SEC EDGAR URL.
 */
export function parseSecEdgarUrl(url: string): {
  cik?: string;
  accessionNumber?: string;
  formType?: string;
} {
  const result: { cik?: string; accessionNumber?: string; formType?: string } = {};

  try {
    // Example: https://www.sec.gov/Archives/edgar/data/1318605/000162828024002390/tsla-20231231.htm
    const match = url.match(/\/data\/(\d+)\/(\d+)/);
    if (match) {
      result.cik = match[1];
      result.accessionNumber = match[2];
    }

    // Try to detect form type from filename
    const filename = url.split("/").pop() || "";
    if (filename.includes("10-k") || filename.includes("10k")) {
      result.formType = "10-K";
    } else if (filename.includes("10-q") || filename.includes("10q")) {
      result.formType = "10-Q";
    } else if (filename.includes("8-k") || filename.includes("8k")) {
      result.formType = "8-K";
    }
  } catch {
    // Ignore parsing errors
  }

  return result;
}

