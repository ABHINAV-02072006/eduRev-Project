// List search (docs/modules/ui-shell.md, "Search"). Client-side: the lists are already scoped to the role by the API,
// so search never shows a record the user couldn't already see.

/** Lower-case, treat "_" and "-" as spaces, collapse spaces ("TIER_2" → "tier 2"). */
export function normalizeSearch(value: string): string {
  return value.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * True when every word of the query appears somewhere in the record's fields (any order), so
 * "react tier 2" finds a TIER_2 opportunity that asks for React. An empty query matches everything.
 */
export function matchesSearch(query: string, fields: (string | number | null | undefined)[]): boolean {
  const words = normalizeSearch(query).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const haystack = normalizeSearch(fields.filter((f) => f !== null && f !== undefined && f !== "").join(" "));
  return words.every((word) => haystack.includes(word));
}
