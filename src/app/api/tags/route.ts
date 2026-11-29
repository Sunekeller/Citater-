import { api, HttpError, json, readJson } from "@/lib/api";
import { listTags, setTagEmoji } from "@/lib/quotes";
import { normalizeTag } from "@/lib/tags";

export const GET = api(async () => json({ tags: listTags() }));

/** Sæt eller fjern ikon for et tag: { tag, emoji } */
export const PUT = api(async (req) => {
  const body = await readJson(req);
  const tag = normalizeTag(String(body.tag ?? ""));
  if (!tag) throw new HttpError(400, "Der mangler et tag.");
  setTagEmoji(tag, typeof body.emoji === "string" ? body.emoji : null);
  return json({ ok: true });
});
