import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "./db";
import { hashPassword, verifyPassword } from "./auth/password";
import { isValidDate } from "./dates";

type Log = (msg: string) => void;

/**
 * Opretter/ajourfører brugere og barn ud fra miljøvariabler. Kan køres igen og igen:
 *   USER1_EMAIL, USER1_PASSWORD, USER1_NAME  (og USER2_…, evt. flere)
 *   CHILD_NAME, CHILD_BIRTH_DATE (YYYY-MM-DD)
 * Miljøvariablerne er sandheden: ændres en adgangskode eller fødselsdato her, slår det igennem ved næste kørsel.
 */
export async function seedFromEnv(env: NodeJS.ProcessEnv = process.env, log: Log = console.log): Promise<void> {
  const db = getDb();
  const { users, children } = schema;

  for (let i = 1; i <= 6; i++) {
    const email = env[`USER${i}_EMAIL`]?.trim().toLowerCase();
    if (!email) continue;
    const password = env[`USER${i}_PASSWORD`] ?? "";
    const displayName = env[`USER${i}_NAME`]?.trim() || email.split("@")[0];
    if (password.length < 8) {
      log(`[seed] USER${i}_PASSWORD skal være mindst 8 tegn – ${email} blev sprunget over.`);
      continue;
    }
    const existing = db.select().from(users).where(sql`lower(${users.email}) = ${email}`).get();
    if (!existing) {
      db.insert(users)
        .values({
          id: crypto.randomUUID(),
          email,
          passwordHash: await hashPassword(password),
          displayName,
          createdAt: new Date().toISOString(),
        })
        .run();
      log(`[seed] Bruger oprettet: ${displayName} <${email}>`);
      continue;
    }
    const patch: Partial<typeof users.$inferInsert> = {};
    if (existing.displayName !== displayName) patch.displayName = displayName;
    // Hash kun igen, hvis adgangskoden faktisk er ændret – ellers ville alle sessioner blive logget ud ved hver start.
    if (!(await verifyPassword(password, existing.passwordHash))) patch.passwordHash = await hashPassword(password);
    if (Object.keys(patch).length > 0) {
      db.update(users).set(patch).where(eq(users.id, existing.id)).run();
      log(`[seed] Bruger opdateret: ${displayName} <${email}>`);
    }
  }

  const name = env.CHILD_NAME?.trim();
  const birthDate = env.CHILD_BIRTH_DATE?.trim();
  const all = db.select().from(children).all();
  if (name && birthDate) {
    if (!isValidDate(birthDate)) {
      log(`[seed] CHILD_BIRTH_DATE skal have formatet ÅÅÅÅ-MM-DD (fik "${birthDate}").`);
    } else if (all.length === 0) {
      db.insert(children).values({ id: crypto.randomUUID(), name, birthDate }).run();
      log(`[seed] Barn oprettet: ${name}, født ${birthDate}`);
    } else if (all.length === 1 && (all[0].name !== name || all[0].birthDate !== birthDate)) {
      db.update(children).set({ name, birthDate }).where(eq(children.id, all[0].id)).run();
      log(`[seed] Barn opdateret: ${name}, født ${birthDate}`);
    }
  }

  const userCount = db.select({ n: sql<number>`count(*)` }).from(users).get()?.n ?? 0;
  const childCount = db.select({ n: sql<number>`count(*)` }).from(children).get()?.n ?? 0;
  if (userCount === 0) log("[seed] ADVARSEL: Der er ingen brugere. Sæt USER1_EMAIL, USER1_PASSWORD og USER1_NAME.");
  if (childCount === 0) log("[seed] ADVARSEL: Der er intet barn. Sæt CHILD_NAME og CHILD_BIRTH_DATE.");
}
