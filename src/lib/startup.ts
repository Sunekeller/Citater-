import { getDb } from "./db";
import { seedFromEnv } from "./seed";
import { purgeExpired } from "./quotes";
import { runWeeklyReminders } from "./notify";

const g = globalThis as unknown as { __guldkornTimer?: NodeJS.Timeout };

/** Køres én gang når serveren starter: migrér, seed fra miljøvariabler, ryd op, planlæg vedligehold. */
export async function startup(): Promise<void> {
  getDb(); // opretter database og kører migreringer
  await seedFromEnv();
  maintenance();
  if (!g.__guldkornTimer) {
    g.__guldkornTimer = setInterval(maintenance, 60 * 60 * 1000);
    g.__guldkornTimer.unref();
  }
}

function maintenance(): void {
  try {
    const n = purgeExpired();
    if (n > 0) console.log(`[guldkorn] ${n} citat(er) slettet permanent fra papirkurven.`);
  } catch (err) {
    console.error("[guldkorn] oprydning fejlede", err);
  }
  runWeeklyReminders().catch((err) => console.error("[guldkorn] påmindelser fejlede", err));
}
