import { eq } from "drizzle-orm";
import { api, json, readJson } from "@/lib/api";
import { getDb, schema } from "@/lib/db";

export const PATCH = api(async (req, user) => {
  const body = await readJson(req);
  if (typeof body.notifyWeekly === "boolean") {
    getDb().update(schema.users).set({ notifyWeekly: body.notifyWeekly }).where(eq(schema.users.id, user.id)).run();
  }
  return json({ ok: true });
});
