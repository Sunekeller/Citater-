import { api, json } from "@/lib/api";
import { endSession } from "@/lib/auth/session";

export const POST = api(async () => {
  await endSession();
  return json({ ok: true });
});
