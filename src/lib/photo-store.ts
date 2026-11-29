import fs from "node:fs";
import path from "node:path";
import { photosDir } from "./config";

/** Filnavne i billedmappen. Stierne i databasen er relative til mappen. */
export function originalName(id: string): string {
  return `${id}.jpg`;
}
export function thumbName(id: string): string {
  return `${id}_thumb.jpg`;
}

/** Absolut sti til en billedfil – altid inde i billedmappen, uanset hvad der står i databasen. */
export function photoFile(relative: string): string {
  return path.join(photosDir(), path.basename(relative));
}

function writeAtomic(file: string, data: Buffer): void {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

export function savePhotoFiles(id: string, original: Buffer, thumb: Buffer): { originalPath: string; thumbPath: string } {
  fs.mkdirSync(photosDir(), { recursive: true });
  writeAtomic(photoFile(originalName(id)), original);
  writeAtomic(photoFile(thumbName(id)), thumb);
  return { originalPath: originalName(id), thumbPath: thumbName(id) };
}

export function removePhotoFiles(p: { originalPath: string; thumbPath: string }): void {
  for (const rel of [p.originalPath, p.thumbPath]) {
    try {
      fs.unlinkSync(photoFile(rel));
    } catch {
      /* filen er allerede væk */
    }
  }
}
