import { api, json } from "@/lib/api";
import { randomQuote } from "@/lib/quotes";

export const GET = api(async (req) => {
  return json({ quote: randomQuote(req.nextUrl.searchParams.get("ikke") ?? undefined) });
});
