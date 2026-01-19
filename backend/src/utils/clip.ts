// src/utils/clip.ts

/**
 * Clips text to a maximum number of characters.
 * Embedding costs money and context windows are finite.
 * This function trims text deterministically.
 */
export function clip(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return text.slice(0, maxChars - 1) + "…";
}

