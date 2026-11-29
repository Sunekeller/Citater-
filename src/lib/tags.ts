export const MAX_TAG_LENGTH = 40;
export const MAX_TAGS = 12;

/** "  Bedste " → "bedste". Små bogstaver, ingen mellemrum i kanterne, ingen # eller komma. */
export function normalizeTag(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/[#,]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("da-DK")
    .slice(0, MAX_TAG_LENGTH)
    .trim();
}

/** Normaliserer en liste af tags og fjerner tomme og dubletter (rækkefølgen bevares). */
export function normalizeTags(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const tag = normalizeTag(item);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}
