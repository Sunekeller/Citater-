import { api, HttpError, json, readJson } from "@/lib/api";
import { getQuote, hardDeleteQuote, softDeleteQuote, updateQuote } from "@/lib/quotes";

type P = { id: string };

export const GET = api<P>(async (_req, _user, { id }) => {
  const quote = getQuote(id, { includeDeleted: true });
  if (!quote) throw new HttpError(404, "Citatet findes ikke.");
  return json({ quote });
});

export const PATCH = api<P>(async (req, _user, { id }) => {
  return json({ quote: updateQuote(id, await readJson(req)) });
});

/**
 * Sletter til papirkurven. Med ?permanent=1 slettes helt – men kun for citater,
 * der allerede ligger i papirkurven, eller som er tomme rester efter et fejlet upload.
 */
export const DELETE = api<P>(async (req, _user, { id }) => {
  if (req.nextUrl.searchParams.get("permanent") === "1") {
    const quote = getQuote(id, { includeDeleted: true });
    if (!quote) throw new HttpError(404, "Citatet findes ikke.");
    const empty = !quote.text && quote.photos.length === 0;
    if (!quote.deletedAt && !empty) throw new HttpError(400, "Flyt citatet til papirkurven først.");
    hardDeleteQuote(id);
    return json({ ok: true });
  }
  softDeleteQuote(id);
  return json({ ok: true });
});
