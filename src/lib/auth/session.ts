import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../db";
import { cookieSecure, SESSION_COOKIE } from "../config";
import { cookieOptions, createToken, passwordFingerprint, verifyToken } from "./token";

export type SessionUser = {
  id: string;
  email: string;
  displayName: string;
  notifyWeekly: boolean;
};

/** Den aktuelle bruger ud fra session-cookien, eller null. Slår altid op i databasen. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const claims = verifyToken(jar.get(SESSION_COOKIE)?.value);
  if (!claims) return null;
  const user = getDb().select().from(schema.users).where(eq(schema.users.id, claims.userId)).get();
  if (!user) return null;
  if (passwordFingerprint(user.passwordHash) !== claims.pw) return null;
  return { id: user.id, email: user.email, displayName: user.displayName, notifyWeekly: user.notifyWeekly };
}

/** Til sider: send til login, hvis man ikke er logget ind. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

export async function startSession(user: { id: string; passwordHash: string }): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, createToken(user.id, passwordFingerprint(user.passwordHash)), cookieOptions(cookieSecure()));
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", { ...cookieOptions(cookieSecure()), maxAge: 0 });
}
