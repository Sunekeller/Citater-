import { api, json } from "@/lib/api";
import { restoreQuote } from "@/lib/quotes";

export const POST = api<{ id: string }>(async (_req, _user, { id }) => {
  restoreQuote(id);
  return json({ ok: true });
});
