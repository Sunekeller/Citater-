/** Normalisering til søgning: små bogstaver med korrekt håndtering af æ, ø og å. */
export function normalizeSearch(s: string): string {
  return s.normalize("NFC").toLocaleLowerCase("da-DK");
}

export function buildSearchText(text: string, context: string | null | undefined, tags: string[]): string {
  return normalizeSearch([text, context ?? "", tags.join(" ")].join("\n"));
}

/** Deler en søgning op i ord; alle ord skal findes. */
export function searchTerms(q: string): string[] {
  return normalizeSearch(q)
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 8);
}

/** Escaper %, _ og \ til brug i LIKE ... ESCAPE '\'. */
export function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
