/**
 * Import af en eksport-fil (zip fra "Mere → Eksport" eller en ren data.json) fra kommandolinjen.
 * Praktisk til meget store filer, hvor upload gennem browseren er upraktisk.
 *   npm run import -- guldkorn-eksport-2026-11-29.zip
 */
import fs from "node:fs";
import { loadEnv } from "./env";

async function main() {
  loadEnv();
  const file = process.argv[2];
  if (!file || !fs.existsSync(file)) {
    console.error("Brug: npm run import -- <sti til eksport-fil>");
    process.exit(1);
  }
  const { importFromFile } = await import("../src/lib/import");
  const { closeDb } = await import("../src/lib/db");
  const result = await importFromFile(file);
  closeDb();
  console.log(`Importeret: ${result.quotesAdded} guldkorn, ${result.photosAdded} billeder.`);
  if (result.quotesSkipped) console.log(`Sprunget over: ${result.quotesSkipped}`);
  if (result.photosMissing) console.log(`Billeder, der manglede i filen: ${result.photosMissing}`);
  for (const w of result.warnings) console.log(`OBS: ${w}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
