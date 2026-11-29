import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "./db";
import { appUrl, smtpConfigured } from "./config";

type Mail = { to: string; subject: string; text: string };
type Sender = (mail: Mail) => Promise<void>;

const WEEK_MS = 7 * 86_400_000;

async function smtpSend(mail: Mail): Promise<void> {
  const { default: nodemailer } = await import("nodemailer");
  const port = Number(process.env.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  await transport.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, ...mail });
}

/**
 * Ugentlig påmindelse (valgfri, slået fra som standard): sender en mail til de brugere, der har
 * slået den til og ikke selv har gemt et guldkorn i 7 dage. Højst én mail pr. uge pr. bruger.
 */
export async function runWeeklyReminders(now: Date = new Date(), send?: Sender): Promise<number> {
  if (!send && !smtpConfigured()) return 0;
  const sender = send ?? smtpSend;
  const db = getDb();
  const { users, quotes } = schema;
  const limit = new Date(now.getTime() - WEEK_MS).toISOString();
  let sent = 0;
  for (const u of db.select().from(users).where(eq(users.notifyWeekly, true)).all()) {
    if (u.lastNotifiedAt && u.lastNotifiedAt > limit) continue;
    const latest = db
      .select({ createdAt: quotes.createdAt })
      .from(quotes)
      .where(eq(quotes.createdBy, u.id))
      .orderBy(desc(quotes.createdAt))
      .limit(1)
      .get();
    // Nye brugere uden citater får først en påmindelse en uge efter oprettelsen.
    if ((latest?.createdAt ?? u.createdAt) > limit) continue;
    try {
      await sender({
        to: u.email,
        subject: "Du har ikke gemt et guldkorn i 7 dage",
        text: `Hej ${u.displayName}\n\nDu har ikke gemt et guldkorn i 7 dage. Har han sagt noget sjovt for nylig?\n\n${appUrl()}/ny\n\nDu kan slå påmindelsen fra under "Mere" i appen.`,
      });
      db.update(users).set({ lastNotifiedAt: now.toISOString() }).where(eq(users.id, u.id)).run();
      sent += 1;
    } catch (err) {
      console.error("[notify] kunne ikke sende påmindelse til", u.email, err);
    }
  }
  return sent;
}
