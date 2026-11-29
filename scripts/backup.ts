/**
 * Backup: pakker databasen og billedmappen til én zip med dato i navnet.
 *   npm run backup              → ./backups/guldkorn-backup-ÅÅÅÅ-MM-DD-TTMM.zip (eller $BACKUP_DIR)
 *   npm run backup -- /en/mappe → gemmer i den angivne mappe
 * Kan køres, mens appen kører: databasen kopieres med SQLites egen backup-funktion, så kopien er konsistent.
 * Gendannelse: se README (npm run restore -- <zip>).
 */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import yazl from "yazl";
import { loadEnv } from "./env";

async function main() {
  loadEnv();
  const { dataDir, dbPath, photosDir } = await import("../src/lib/config");
  if (!fs.existsSync(dbPath())) {
    console.error(`Fandt ingen database i ${dbPath()}. Er DATA_DIR sat rigtigt?`);
    process.exit(1);
  }
  const outDir = path.resolve(process.argv[2] || process.env.BACKUP_DIR || "./backups");
  fs.mkdirSync(outDir, { recursive: true });
  const now = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}`;
  const zipPath = path.join(outDir, `guldkorn-backup-${stamp}.zip`);

  // 1) Konsistent kopi af databasen (også selv om appen skriver imens).
  const snapshot = path.join(outDir, `.guldkorn-${process.pid}.db`);
  const db = new Database(dbPath(), { readonly: true });
  await db.backup(snapshot);
  db.close();

  // 2) Zip: guldkorn.db + photos/ (+ sessionshemmeligheden, hvis appen selv har lavet én).
  const zip = new yazl.ZipFile();
  zip.addFile(snapshot, "guldkorn.db");
  let photos = 0;
  if (fs.existsSync(photosDir())) {
    for (const name of fs.readdirSync(photosDir()).sort()) {
      const file = path.join(photosDir(), name);
      if (fs.statSync(file).isFile() && name.endsWith(".jpg")) {
        zip.addFile(file, `photos/${name}`, { compress: false });
        photos += 1;
      }
    }
  }
  const secret = path.join(dataDir(), ".session-secret");
  if (fs.existsSync(secret)) zip.addFile(secret, ".session-secret");
  zip.end();
  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(zipPath);
    out.on("close", () => resolve());
    out.on("error", reject);
    zip.outputStream.on("error", reject);
    zip.outputStream.pipe(out);
  });
  fs.rmSync(snapshot, { force: true });

  const mb = (fs.statSync(zipPath).size / 1024 / 1024).toFixed(1);
  console.log(`Backup gemt: ${zipPath} (${mb} MB, ${photos} billedfiler)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
