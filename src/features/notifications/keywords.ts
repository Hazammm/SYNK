// Keyword alerts: a person lists words (up to 10, 2 to 40 characters) and is alerted when someone posts one of
// them in a channel they belong to. Matching ignores case and only counts whole words, so "api" does not match
// "capital".
export const MAX_KEYWORDS = 10;

export function normalizeKeywords(words: string[]): string[] {
  const clean = words.map(word => word.trim().toLowerCase().replace(/\s+/g, " ")).filter(word => word.length >= 2 && word.length <= 40);
  return [...new Set(clean)].slice(0, MAX_KEYWORDS);
}

const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The first keyword the text contains as a whole word, or null.
export function matchKeyword(text: string, keywords: string[]): string | null {
  for (const keyword of keywords) {
    if (new RegExp(`(?<![\\p{L}\\p{N}_])${escape(keyword)}(?![\\p{L}\\p{N}_])`, "iu").test(text)) return keyword;
  }
  return null;
}
