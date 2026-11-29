import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeWebStream } from "node:stream/web";
import { api, HttpError, json } from "@/lib/api";
import { importFromFile } from "@/lib/import";
import { tmpDir } from "@/lib/config";

export const maxDuration = 600;

/** Import af en eksport-fil (zip eller data.json). Filen sendes som request-body og streames til disk. */
export const POST = api(async (req) => {
  if (!req.body) throw new HttpError(400, "Der mangler en fil.");
  fs.mkdirSync(tmpDir(), { recursive: true });
  const file = path.join(tmpDir(), `import-${crypto.randomUUID()}`);
  try {
    await pipeline(Readable.fromWeb(req.body as unknown as NodeWebStream), fs.createWriteStream(file));
    if (fs.statSync(file).size === 0) throw new HttpError(400, "Filen er tom.");
    return json({ result: await importFromFile(file) });
  } finally {
    fs.rmSync(file, { force: true });
  }
});
