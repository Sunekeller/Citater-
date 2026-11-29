/**
 * Gendannelse fra en backup lavet med `npm run backup`.
 *   npm run restore -- backups/guldkorn-backup-2026-11-29-0900.zip
 * STOP appen først. Den nuværende datamappe overskrives ikke blindt: findes der allerede en database,
 * flyttes den (og billederne) til en mappe ved siden af, så intet går tabt.
 */
import fs from "node:fs";
import path from "node:path";
import yauzl from "yauzl";
import { loadEnv } from "./env";

function extract(zipPath: string, target: string): Promise<number> {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true }, (err, zip) => {
      if (err || !zip) return reject(err ?? new Error("Kunne ikke åbne zip-filen."));
      let count = 0;
      zip.on("error", reject);
      zip.on("end", () => resolve(count));
      zip.on("entry", (entry: yauzl.Entry) => {
        const name = entry.fileName;
        // Kun de filer, en Guldkorn-backup indeholder – og aldrig stier, der peger ud af datamappen.
        const ok = name === "guldkorn.db" || name === ".session-secret" || /^photos\/[A-Za-z0-9_-]+\.jpg$/.test(name);
        if (!ok) return zip.readEntry();
        zip.openReadStream(entry, (e2, stream) => {
          if (e2 || !stream) return reject(e2 ?? new Error("Kunne ikke læse fra zip-filen."));
          const dest = path.join(target, name);
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          const out = fs.createWriteStream(dest, name === ".session-secret" ? { mode: 0o600 } : {});
          out.on("close", () => {
            count += 1;
            zip.readEntry();
          });
          out.on("error", reject);
          stream.pipe(out);
        });
      });
      zip.readEntry();
    });
  });
}

async function main() {
  loadEnv();
  const zipPath = process.argv[2];
  if (!zipPath || !fs.existsSync(zipPath)) {
    console.error("Brug: npm run restore -- <sti til backup-zip>");
    process.exit(1);
  }
  const { dataDir, dbPath, photosDir } = await import("../src/lib/config");
  fs.mkdirSync(dataDir(), { recursive: true });

  if (fs.existsSync(dbPath())) {
    const aside = path.join(dataDir(), `foer-gendannelse-${new Date().toISOString().replace(/[:.]/g, "-")}`);
    fs.mkdirSync(aside, { recursive: true });
    fs.renameSync(dbPath(), path.join(aside, "guldkorn.db"));
    if (fs.existsSync(photosDir())) fs.renameSync(photosDir(), path.join(aside, "photos"));
    console.log(`De nuværende data er flyttet til ${aside}`);
  }

  const files = await extract(path.resolve(zipPath), dataDir());
  if (!fs.existsSync(dbPath())) {
    console.error("Zip-filen indeholdt ingen guldkorn.db – er det en backup fra `npm run backup`?");
    process.exit(1);
  }
  fs.mkdirSync(photosDir(), { recursive: true });
  console.log(`Gendannet ${files} filer til ${dataDir()}. Start appen igen.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
