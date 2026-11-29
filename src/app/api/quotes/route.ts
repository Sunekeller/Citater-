import { api, json, readJson } from "@/lib/api";
import { parseFilters } from "@/lib/filters";
import { createQuote, listQuotes } from "@/lib/quotes";
import { PAGE_SIZE } from "@/lib/config";

export const GET = api(async (req) => {
  const params = req.nextUrl.searchParams;
  const offset = Math.max(0, Number(params.get("offset")) || 0);
  return json(listQuotes(parseFilters(params), { offset, limit: PAGE_SIZE }));
});

export const POST = api(async (req, user) => {
  const body = await readJson(req);
  const quote = createQuote(user.id, body, { photosPending: Number(body.photosPending) > 0 });
  return json({ quote }, 201);
});
