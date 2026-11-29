import fs from "node:fs";
import type { Writable } from "node:stream";
import yazl from "yazl";
import { asc } from "drizzle-orm";
import { getDb, schema } from "./db";
import { photoFile } from "./photo-store";

export const EXPORT_FORMAT = "guldkorn-export";
export const EXPORT_VERSION = 1;

export type ExportPhoto = {
  id: string;
  sortOrder: number;
  /** Sti i zip-filen, fx "photos/<id>.jpg". */
  file: string;
  width: number;
  height: number;
  takenAt: string | null;
  createdAt: string;
};

export type ExportQuote = {
  id: string;
  childId: string;
  createdBy: string;
  text: string;
  saidAt: string;
  context: string | null;
  tags: string[];
  isFavorite: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  photos: ExportPhoto[];
};

export type ExportData = {
  format: typeof EXPORT_FORMAT;
  version: number;
  exportedAt: string;
  users: { id: string; email: string; displayName: string }[];
  children: { id: string; name: string; birthDate: string }[];
  tagIcons: { tag: string; emoji: string }[];
  quotes: ExportQuote[];
};

/** Hele samlingen som ét JSON-dokument (inkl. papirkurven). Adgangskoder eksporteres ikke. */
export function buildExportData(now: Date = new Date()): ExportData {
  const db = getDb();
  const photoRows = db.select().from(schema.photos).orderBy(asc(schema.photos.sortOrder), asc(schema.photos.createdAt)).all();
  const quoteRows = db.select().from(schema.quotes).orderBy(asc(schema.quotes.saidAt), asc(schema.quotes.createdAt), asc(schema.quotes.id)).all();
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    users: db
      .select({ id: schema.users.id, email: schema.users.email, displayName: schema.users.displayName })
      .from(schema.users)
      .orderBy(asc(schema.users.email))
      .all(),
    children: db.select().from(schema.children).orderBy(asc(schema.children.name)).all(),
    tagIcons: db.select().from(schema.tagIcons).orderBy(asc(schema.tagIcons.tag)).all(),
    quotes: quoteRows.map((q) => ({
      id: q.id,
      childId: q.childId,
      createdBy: q.createdBy,
      text: q.text,
      saidAt: q.saidAt,
      context: q.context,
      tags: q.tags ?? [],
      isFavorite: q.isFavorite,
      deletedAt: q.deletedAt,
      createdAt: q.createdAt,
      updatedAt: q.updatedAt,
      photos: photoRows
        .filter((p) => p.quoteId === q.id)
        .map((p) => ({
          id: p.id,
          sortOrder: p.sortOrder,
          file: `photos/${p.id}.jpg`,
          width: p.width,
          height: p.height,
          takenAt: p.takenAt,
          createdAt: p.createdAt,
        })),
    })),
  };
}

/**
 * Bygger en zip med data.json + photos/<id>.jpg (de gemte originaler).
 * Zip-filen streames, så den ikke skal ligge i hukommelsen.
 */
export function createExportZip(now: Date = new Date()): { stream: NodeJS.ReadableStream; data: ExportData } {
  const db = getDb();
  const data = buildExportData(now);
  const paths = new Map(db.select({ id: schema.photos.id, path: schema.photos.originalPath }).from(schema.photos).all().map((p) => [p.id, p.path]));
  const zip = new yazl.ZipFile();
  zip.addBuffer(Buffer.from(JSON.stringify(data, null, 2), "utf8"), "data.json");
  for (const q of data.quotes) {
    for (const p of q.photos) {
      const file = photoFile(paths.get(p.id) ?? `${p.id}.jpg`);
      // Billeder er allerede komprimerede – gem dem uden ekstra komprimering.
      if (fs.existsSync(file)) zip.addFile(file, p.file, { compress: false });
    }
  }
  zip.end();
  return { stream: zip.outputStream, data };
}

export function writeExportZip(target: Writable, now: Date = new Date()): Promise<ExportData> {
  return new Promise((resolve, reject) => {
    const { stream, data } = createExportZip(now);
    stream.on("error", reject);
    target.on("error", reject);
    target.on("finish", () => resolve(data));
    stream.pipe(target);
  });
}

export function exportFileName(now: Date = new Date()): string {
  return `guldkorn-eksport-${now.toISOString().slice(0, 10)}.zip`;
}
