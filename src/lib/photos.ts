import sharp, { type Metadata, type Sharp } from "sharp";
import exifr from "exifr";
import { and, asc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "./db";
import { HttpError } from "./errors";
import { MAX_PHOTOS, PHOTO_MAX_PX, THUMB_PX } from "./config";
import { exifToTimestamp } from "./dates";
import { removePhotoFiles, savePhotoFiles } from "./photo-store";
import type { PhotoDTO } from "./types";

const { photos, quotes } = schema;

export type ProcessedImage = {
  original: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
  takenAt: string | null;
};

const SUPPORTED = new Set(["jpeg", "png", "webp", "heif"]);

/** Læser optagelsestidspunktet fra EXIF, før EXIF fjernes. */
async function readTakenAt(exif: Buffer | undefined): Promise<string | null> {
  if (!exif || exif.length < 12) return null;
  // sharp leverer EXIF med "Exif\0\0"-præfiks; exifr vil have den rå TIFF-blok.
  const tiff = exif.subarray(0, 6).toString("latin1") === "Exif\0\0" ? exif.subarray(6) : exif;
  try {
    const tags = await exifr.parse(tiff, {
      pick: ["DateTimeOriginal", "CreateDate", "ModifyDate"],
      reviveValues: false,
    });
    return (
      exifToTimestamp(tags?.DateTimeOriginal) ?? exifToTimestamp(tags?.CreateDate) ?? exifToTimestamp(tags?.ModifyDate)
    );
  } catch {
    return null;
  }
}

/** HEIC (HEVC) kan sharp ikke selv afkode af patenthensyn, så det gøres med libheif (WASM). */
async function decodeHeic(input: Buffer): Promise<Sharp> {
  const { default: decode } = await import("heic-decode");
  const img = await decode({ buffer: input });
  return sharp(Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength), {
    raw: { width: img.width, height: img.height, channels: 4 },
  });
}

/**
 * Gør et uploadet billede klar til lagring:
 * - JPEG, PNG, WebP og HEIC/HEIF accepteres og gemmes altid som JPEG (kvalitet 85)
 * - nedskaleres til maks. 2000 px på længste side, plus en thumbnail på 400 px
 * - roteres efter EXIF-orientering, hvorefter al EXIF (inkl. GPS) fjernes
 */
export async function processImage(input: Buffer): Promise<ProcessedImage> {
  let meta: Metadata;
  try {
    meta = await sharp(input, { failOn: "none" }).metadata();
  } catch {
    throw new HttpError(415, "Filen kunne ikke læses som et billede.");
  }
  if (!meta.format || !SUPPORTED.has(meta.format)) {
    throw new HttpError(415, "Formatet understøttes ikke. Brug JPEG, PNG, HEIC eller WebP.");
  }
  const takenAt = await readTakenAt(meta.exif);

  let image: Sharp;
  if (meta.format === "heif" && meta.compression !== "av1") {
    try {
      image = await decodeHeic(input); // libheif har allerede roteret billedet korrekt
    } catch (err) {
      console.error("[photos] HEIC-afkodning fejlede", err);
      throw new HttpError(415, "HEIC-billedet kunne ikke læses.");
    }
  } else {
    image = sharp(input, { failOn: "none" }).rotate();
  }

  try {
    const { data: original, info } = await image
      .resize({ width: PHOTO_MAX_PX, height: PHOTO_MAX_PX, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 85, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    const thumb = await makeThumb(original);
    return { original, thumb, width: info.width, height: info.height, takenAt };
  } catch (err) {
    console.error("[photos] billedbehandling fejlede", err);
    throw new HttpError(415, "Billedet kunne ikke behandles.");
  }
}

export function makeThumb(original: Buffer): Promise<Buffer> {
  return sharp(original)
    .resize({ width: THUMB_PX, height: THUMB_PX, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();
}

function toDto(p: typeof photos.$inferSelect): PhotoDTO {
  return { id: p.id, width: p.width, height: p.height, sortOrder: p.sortOrder, takenAt: p.takenAt };
}

/** Behandler og gemmer et billede på et citat. Citatet skal findes i forvejen. */
export async function addPhoto(quoteId: string, input: Buffer): Promise<PhotoDTO> {
  const db = getDb();
  const quote = db.select({ id: quotes.id }).from(quotes).where(eq(quotes.id, quoteId)).get();
  if (!quote) throw new HttpError(404, "Citatet findes ikke.");
  const stats = () =>
    db
      .select({ n: sql<number>`count(*)`, max: sql<number | null>`max(${photos.sortOrder})` })
      .from(photos)
      .where(eq(photos.quoteId, quoteId))
      .get()!;
  if (stats().n >= MAX_PHOTOS) throw new HttpError(400, `Der kan højst være ${MAX_PHOTOS} billeder på et citat.`);

  const processed = await processImage(input);
  const id = crypto.randomUUID();
  const paths = savePhotoFiles(id, processed.original, processed.thumb);
  try {
    const s = stats();
    if (s.n >= MAX_PHOTOS) throw new HttpError(400, `Der kan højst være ${MAX_PHOTOS} billeder på et citat.`);
    const row = {
      id,
      quoteId,
      sortOrder: (s.max ?? -1) + 1,
      ...paths,
      width: processed.width,
      height: processed.height,
      takenAt: processed.takenAt,
      createdAt: new Date().toISOString(),
    };
    db.insert(photos).values(row).run();
    db.update(quotes).set({ updatedAt: row.createdAt }).where(eq(quotes.id, quoteId)).run();
    return toDto(row);
  } catch (err) {
    removePhotoFiles(paths);
    throw err;
  }
}

export function getPhoto(id: string) {
  return getDb().select().from(photos).where(eq(photos.id, id)).get() ?? null;
}

/** Sletter ét billede. Det sidste billede på et citat uden tekst kan ikke slettes. */
export function deletePhoto(id: string): void {
  const db = getDb();
  const photo = getPhoto(id);
  if (!photo) throw new HttpError(404, "Billedet findes ikke.");
  const quote = db.select().from(quotes).where(eq(quotes.id, photo.quoteId)).get();
  const remaining =
    db.select({ n: sql<number>`count(*)` }).from(photos).where(eq(photos.quoteId, photo.quoteId)).get()?.n ?? 0;
  if (quote && !quote.text && remaining <= 1) {
    throw new HttpError(400, "Et citat uden tekst skal have mindst ét billede. Slet hele citatet i stedet.");
  }
  db.delete(photos).where(eq(photos.id, id)).run();
  removePhotoFiles(photo);
}

/** Sætter rækkefølgen på et citats billeder. `order` skal indeholde præcis citatets billed-id'er. */
export function reorderPhotos(quoteId: string, order: unknown): void {
  const db = getDb();
  const existing = db.select({ id: photos.id }).from(photos).where(eq(photos.quoteId, quoteId)).orderBy(asc(photos.sortOrder)).all();
  const ids = Array.isArray(order) ? order.filter((x): x is string => typeof x === "string") : [];
  const same = ids.length === existing.length && new Set(ids).size === ids.length && existing.every((e) => ids.includes(e.id));
  if (!same) throw new HttpError(400, "Rækkefølgen passer ikke til citatets billeder.");
  db.transaction((tx) => {
    ids.forEach((id, i) => {
      tx.update(photos).set({ sortOrder: i }).where(and(eq(photos.id, id), eq(photos.quoteId, quoteId))).run();
    });
  });
}
