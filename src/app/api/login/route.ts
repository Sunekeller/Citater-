import { NextRequest } from "next/server";
import { sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { clientIp, json, sameOrigin } from "@/lib/api";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { loginBlockedFor, recordLoginFailure, recordLoginSuccess } from "@/lib/auth/ratelimit";
import { startSession } from "@/lib/auth/session";

// Bruges til at bruge lige lang tid på ukendte e-mails som på kendte.
let dummyHash: Promise<string> | undefined;

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Ugyldig oprindelse." }, 403);
  let email = "";
  let password = "";
  try {
    const body = await req.json();
    email = String(body?.email ?? "").trim().toLowerCase();
    password = String(body?.password ?? "");
  } catch {
    return json({ error: "Ugyldige data." }, 400);
  }
  if (!email || !password) return json({ error: "Skriv e-mail og adgangskode." }, 400);

  const ip = clientIp(req);
  const wait = loginBlockedFor(ip, email);
  if (wait > 0) {
    const minutes = Math.ceil(wait / 60);
    return json({ error: `For mange forsøg. Prøv igen om ${minutes} ${minutes === 1 ? "minut" : "minutter"}.` }, 429);
  }

  const user = getDb().select().from(schema.users).where(sql`lower(${schema.users.email}) = ${email}`).get();
  const ok = await verifyPassword(password, user?.passwordHash ?? (await (dummyHash ??= hashPassword("ingen-bruger"))));
  if (!user || !ok) {
    recordLoginFailure(ip, email);
    return json({ error: "Forkert e-mail eller adgangskode." }, 401);
  }
  recordLoginSuccess(ip, email);
  await startSession(user);
  return json({ ok: true, displayName: user.displayName });
}
