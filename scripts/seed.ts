/**
 * Opretter/ajourfører brugere og barn ud fra miljøvariabler (læser også .env).
 *   npm run seed
 * Samme logik kører automatisk, hver gang serveren starter.
 */
import { loadEnv } from "./env";

async function main() {
  loadEnv();
  const { seedFromEnv } = await import("../src/lib/seed");
  const { closeDb } = await import("../src/lib/db");
  await seedFromEnv();
  closeDb();
  console.log("[seed] Færdig.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
