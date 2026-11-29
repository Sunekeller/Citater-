import fs from "node:fs";
import yauzl from "yauzl";
import sharp from "sharp";
import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "./db";
import { HttpError } from "./errors";
import { isValidDate } from "./dates";
import { normalizeTags } from "./tags";
import { buildSearchText } from "./search";
import { DISABLED_PASSWORD } from "./auth/password";
import { makeThumb, processImage } from "./photos";
import { removePhotoFiles, savePhotoFiles } from "./photo-store";
import { PHOTO_MAX_PX } from "./config";
import { EXPORT_FORMAT, EXPORT_VERSION, type ExportData, type ExportQuote } from "./export";

export type ImportResult = {
  quotesAdded: number;
  quotesSkipped: number;
  photosAdded: number;
  photosMissing: number;
  usersCreated: number;
  warnings: string[];
};

const INVALID = "Filen er ikke en gyldig Guldkorn-eksport.";
const MAX_ENTRY_BYTES = 60 * 1024 * 1024;

const str = (v: unknown): v is string => typeof v === "string";

/** Validerer og normaliserer indholdet af data.json. */
export function parseExportData(raw: unknown): ExportData {
  const d = raw as Partial<ExportData> | null;
  if (!d || typeof d !== "object" || d.format !== EXPORT_FORMAT) throw new HttpError(400, INVALID);
  if (typeof d.version !== "number" || d.version > EXPORT_VERSION) {
    throw new HttpError(400, "Eksporten er lavet med en nyere version af Guldkorn.");
  }
  if (!Array.isArray(d.quotes) || !Array.isArray(d.users) || !Array.isArray(d.children)) throw new HttpError(400, INVALID);
  for (const u of d.users) if (!str(u?.id) || !str(u.email) || !str(u.displayName)) throw new HttpError(400, INVALID);
  for (const c of d.children) if (!str(c?.id) || !str(c.name) || !isValidDate(c.birthDate)) throw new HttpError(400, INVALID);
  for (const q of d.quotes) {
    if (!str(q?.id) || !str(q.childId) || !str(q.createdBy) || !str(q.text) || !isValidDate(q.saidAt)) {
      throw new HttpError(400, INVALID);
    }
    if (!Array.isArray(q.photos)) throw new HttpError(400, INVALID);
    for (const p of q.photos) if (!str(p?.id) || !str(p.file)) throw new HttpError(400, INVALID);
  }
  return {
    format: EXPORT_FORMAT,
    version: d.version,
    exportedAt: str(d.exportedAt) ? d.exportedAt : "",
    users: d.users,
    children: d.children,
    tagIcons: Array.isArray(d.tagIcons) ? d.tagIcons.filter((t) => str(t?.tag) && str(t.emoji)) : [],
    quotes: d.quotes,
  };
}

type PhotoSource = (file: string) => Promise<Buffer | null>;

type Zip = { entries: Map<string, yauzl.Entry>; read: (entry: yauzl.Entry) => Promise<Buffer>; close: () => void };

function openZip(file: string): Promise<Zip> {
  return new Promise((resolve, reject) => {
    yauzl.open(file, { lazyEntries: true, autoClose: false }, (err, zip) => {
      if (err || !zip) return reject(new HttpError(400, "Zip-filen kunne ikke læses."));
      const entries = new Map<string, yauzl.Entry>();
      zip.on("entry", (e: yauzl.Entry) => {
        entries.set(e.fileName, e);
        zip.readEntry();
      });
      zip.on("error", () => reject(new HttpError(400, "Zip-filen kunne ikke læses.")));
      zip.on("end", () =>
        resolve({
          entries,
          close: () => zip.close(),
          read: (entry) =>
            new Promise<Buffer>((res, rej) => {
              if (entry.uncompressedSize > MAX_ENTRY_BYTES) return rej(new Error("for stor fil i zip"));
              zip.openReadStream(entry, (e2, stream) => {
                if (e2 || !stream) return rej(e2 ?? new Error("kan ikke læse"));
                const chunks: Buffer[] = [];
                let size = 0;
                stream.on("data", (c: Buffer) => {
                  size += c.length;
                  if (size > MAX_ENTRY_BYTES) stream.destroy(new Error("for stor fil i zip"));
                  else chunks.push(c);
                });
                stream.on("error", rej);
                stream.on("end", () => res(Buffer.concat(chunks)));
              });
            }),
        }),
      );
      zip.readEntry();
    });
  });
}

/** Importerer en eksport-fil: enten zip (data.json + photos/) eller en ren data.json uden billeder. */
export async function importFromFile(file: string): Promise<ImportResult> {
  const fd = fs.openSync(file, "r");
  const head = Buffer.alloc(4);
  fs.readSync(fd, head, 0, 4, 0);
  fs.closeSync(fd);

  if (head[0] === 0x50 && head[1] === 0x4b) {
    const zip = await openZip(file);
    try {
      const entry = zip.entries.get("data.json");
      if (!entry) throw new HttpError(400, "Zip-filen mangler data.json.");
      const data = parseJson((await zip.read(entry)).toString("utf8"));
      return await importData(data, async (name) => {
        const e = zip.entries.get(name);
        return e ? zip.read(e) : null;
      });
    } finally {
      zip.close();
    }
  }
  if (fs.statSync(file).size > MAX_ENTRY_BYTES) throw new HttpError(400, INVALID);
  return importData(parseJson(fs.readFileSync(file, "utf8")), async () => null);
}

function parseJson(text: string): ExportData {
  try {
    return parseExportData(JSON.parse(text));
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, INVALID);
  }
}

/**
 * Et importeret billede gemmes uændret, hvis det allerede overholder reglerne
 * (JPEG, maks. 2000 px, ingen EXIF). Ellers køres det gennem den normale billedbehandling.
 */
async function prepareImported(buf: Buffer): Promise<{ original: Buffer; thumb: Buffer; width: number; height: number }> {
  const meta = await sharp(buf).metadata();
  const clean =
    meta.format === "jpeg" &&
    !meta.exif &&
    !meta.xmp &&
    (meta.orientation ?? 1) === 1 &&
    Math.max(meta.width ?? 0, meta.height ?? 0) <= PHOTO_MAX_PX &&
    (meta.width ?? 0) > 0;
  if (clean) return { original: buf, thumb: await makeThumb(buf), width: meta.width!, height: meta.height! };
  const p = await processImage(buf);
  return { original: p.original, thumb: p.thumb, width: p.width, height: p.height };
}

export async function importData(data: ExportData, loadPhoto: PhotoSource): Promise<ImportResult> {
  const db = getDb();
  const { users, children, quotes, photos, tagIcons } = schema;
  const result: ImportResult = { quotesAdded: 0, quotesSkipped: 0, photosAdded: 0, photosMissing: 0, usersCreated: 0, warnings: [] };

  // Brugere: genbrug på e-mail; ellers opret en bruger uden login, så "oprettet af" bevares.
  const userMap = new Map<string, string>();
  for (const u of data.users) {
    const email = u.email.trim().toLowerCase();
    const existing =
      db.select().from(users).where(sql`lower(${users.email}) = ${email}`).get() ??
      db.select().from(users).where(eq(users.id, u.id)).get();
    if (existing) {
      userMap.set(u.id, existing.id);
      continue;
    }
    db.insert(users)
      .values({ id: u.id, email, passwordHash: DISABLED_PASSWORD, displayName: u.displayName, createdAt: new Date().toISOString() })
      .run();
    userMap.set(u.id, u.id);
    result.usersCreated += 1;
    result.warnings.push(`Brugeren ${u.displayName} (${email}) er oprettet uden adgangskode. Giv den en med seed-scriptet, hvis den skal kunne logge ind.`);
  }

  // Børn: findes id'et ikke, og er der præcis ét barn begge steder, er det samme barn.
  const childMap = new Map<string, string>();
  const localChildren = db.select().from(children).all();
  for (const c of data.children) {
    const byId = localChildren.find((l) => l.id === c.id);
    const target = byId ?? (localChildren.length === 1 && data.children.length === 1 ? localChildren[0] : undefined);
    if (target) {
      childMap.set(c.id, target.id);
      if (target.birthDate !== c.birthDate) {
        result.warnings.push(
          `Fødselsdatoen i eksporten (${c.birthDate}) afviger fra installationens (${target.birthDate}). Ret CHILD_BIRTH_DATE, hvis aldrene skal passe.`,
        );
      }
    } else {
      db.insert(children).values({ id: c.id, name: c.name, birthDate: c.birthDate }).run();
      childMap.set(c.id, c.id);
    }
  }

  for (const t of data.tagIcons) {
    db.insert(tagIcons).values({ tag: t.tag, emoji: t.emoji }).onConflictDoNothing().run();
  }

  for (const q of data.quotes) {
    if (db.select({ id: quotes.id }).from(quotes).where(eq(quotes.id, q.id)).get()) {
      result.quotesSkipped += 1;
      continue;
    }
    const childId = childMap.get(q.childId);
    const createdBy = userMap.get(q.createdBy);
    if (!childId || !createdBy) {
      result.warnings.push(`Citatet fra ${q.saidAt} blev sprunget over, fordi barn eller bruger mangler i eksporten.`);
      result.quotesSkipped += 1;
      continue;
    }

    const prepared = await loadQuotePhotos(q, loadPhoto, result);
    if (!q.text.trim() && prepared.length === 0) {
      result.warnings.push(`Et billede-citat fra ${q.saidAt} blev sprunget over, fordi billedfilerne mangler.`);
      result.quotesSkipped += 1;
      continue;
    }

    const tags = normalizeTags(q.tags);
    const now = new Date().toISOString();
    const saved: { originalPath: string; thumbPath: string }[] = [];
    try {
      const rows = prepared.map((p) => {
        const paths = savePhotoFiles(p.id, p.original, p.thumb);
        saved.push(paths);
        return { ...p.row, ...paths };
      });
      db.transaction((tx) => {
        tx.insert(quotes)
          .values({
            id: q.id,
            childId,
            createdBy,
            text: q.text,
            saidAt: q.saidAt,
            context: typeof q.context === "string" && q.context ? q.context : null,
            tags,
            isFavorite: q.isFavorite === true,
            deletedAt: typeof q.deletedAt === "string" ? q.deletedAt : null,
            createdAt: typeof q.createdAt === "string" ? q.createdAt : now,
            updatedAt: typeof q.updatedAt === "string" ? q.updatedAt : now,
            searchText: buildSearchText(q.text, q.context, tags),
          })
          .run();
        for (const row of rows) tx.insert(photos).values({ ...row, quoteId: q.id }).run();
      });
      result.quotesAdded += 1;
      result.photosAdded += rows.length;
    } catch (err) {
      for (const s of saved) removePhotoFiles(s);
      throw err;
    }
  }
  return result;
}

async function loadQuotePhotos(q: ExportQuote, loadPhoto: PhotoSource, result: ImportResult) {
  const db = getDb();
  const out: {
    id: string;
    original: Buffer;
    thumb: Buffer;
    row: { id: string; sortOrder: number; width: number; height: number; takenAt: string | null; createdAt: string };
  }[] = [];
  for (const [i, p] of q.photos.entries()) {
    if (db.select({ id: schema.photos.id }).from(schema.photos).where(eq(schema.photos.id, p.id)).get()) continue;
    let buf: Buffer | null = null;
    try {
      buf = await loadPhoto(p.file);
    } catch {
      buf = null;
    }
    if (!buf) {
      result.photosMissing += 1;
      continue;
    }
    try {
      const img = await prepareImported(buf);
      out.push({
        id: p.id,
        original: img.original,
        thumb: img.thumb,
        row: {
          id: p.id,
          sortOrder: Number.isInteger(p.sortOrder) ? p.sortOrder : i,
          width: img.width,
          height: img.height,
          takenAt: typeof p.takenAt === "string" ? p.takenAt : null,
          createdAt: typeof p.createdAt === "string" ? p.createdAt : new Date().toISOString(),
        },
      });
    } catch {
      result.photosMissing += 1;
    }
  }
  return out;
}
