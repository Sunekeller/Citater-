import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { processImage, addPhoto, getPhoto } from "@/lib/photos";
import { createQuote, hardDeleteQuote } from "@/lib/quotes";
import { photoFile } from "@/lib/photo-store";
import { photosDir } from "@/lib/config";
import { cleanup, fixture, freshInstall, seedBasics } from "./helpers";

let dir: string;
let userId: string;

beforeAll(() => {
  dir = freshInstall("photos");
  userId = seedBasics().mor.id;
});
afterAll(() => cleanup(dir));

async function expectClean(buf: Buffer) {
  const meta = await sharp(buf).metadata();
  expect(meta.format).toBe("jpeg");
  expect(meta.exif).toBeUndefined();
  expect(meta.xmp).toBeUndefined();
  expect(meta.iptc).toBeUndefined();
  expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(2000);
  // Ingen spor af kamera eller GPS i de rå bytes.
  expect(buf.includes(Buffer.from("Exif"))).toBe(false);
  expect(buf.includes(Buffer.from("Apple"))).toBe(false);
  return meta;
}

describe("billedbehandling", () => {
  it("nedskalerer JPEG til maks. 2000 px, roterer efter EXIF og fjerner EXIF/GPS", async () => {
    const input = fixture("foto-exif.jpg"); // 3000x2000 med orientering 6 (skal roteres 90°) og GPS
    const before = await sharp(input).metadata();
    expect(before.exif).toBeDefined();

    const out = await processImage(input);
    const meta = await expectClean(out.original);
    // Roteret: liggende 3000x2000 bliver stående 1333x2000.
    expect([meta.width, meta.height]).toEqual([1333, 2000]);
    expect([out.width, out.height]).toEqual([1333, 2000]);
    // Optagelsestidspunktet er læst, før EXIF blev fjernet.
    expect(out.takenAt).toBe("2025-06-14T10:22:33");

    const thumb = await expectClean(out.thumb);
    expect(Math.max(thumb.width!, thumb.height!)).toBe(400);
  });

  it("konverterer HEIC fra iPhone til JPEG", async () => {
    const out = await processImage(fixture("iphone.heic")); // 2400x3200 HEVC
    const meta = await expectClean(out.original);
    expect([meta.width, meta.height]).toEqual([1500, 2000]);
    expect(out.takenAt).toBe("2025-06-14T10:22:33");
    // Farverne er bevaret nogenlunde (midten af billedet er en lyserød cirkel).
    const { data } = await sharp(out.original).extract({ left: 740, top: 990, width: 20, height: 20 }).raw().toBuffer({ resolveWithObject: true });
    expect(data[0]).toBeGreaterThan(200); // R
    expect(data[2]).toBeGreaterThan(150); // B
  });

  it("konverterer PNG og WebP til JPEG uden at forstørre små billeder", async () => {
    const png = await processImage(fixture("tegning.png")); // 1200x1600
    expect([png.width, png.height]).toEqual([1200, 1600]);
    await expectClean(png.original);
    expect(png.takenAt).toBeNull();

    const webp = await processImage(fixture("skilt.webp")); // 1600x1200
    expect([webp.width, webp.height]).toEqual([1600, 1200]);
    await expectClean(webp.original);
  });

  it("afviser filer, der ikke er billeder, og formater der ikke understøttes", async () => {
    await expect(processImage(Buffer.from("ikke et billede"))).rejects.toThrow(/billede/);
    const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: "#f00" } }).gif().toBuffer();
    await expect(processImage(gif)).rejects.toThrow(/understøttes ikke/);
  });

  it("gemmer original og thumbnail på disk og rydder op, når citatet slettes permanent", async () => {
    const q = createQuote(userId, { text: "Med billede", saidAt: "2026-01-01" });
    const dto = await addPhoto(q.id, fixture("foto-exif.jpg"));
    const row = getPhoto(dto.id)!;
    expect(row.takenAt).toBe("2025-06-14T10:22:33");
    const original = photoFile(row.originalPath);
    const thumb = photoFile(row.thumbPath);
    expect(path.dirname(original)).toBe(photosDir());
    await expectClean(fs.readFileSync(original));
    await expectClean(fs.readFileSync(thumb));

    hardDeleteQuote(q.id);
    expect(fs.existsSync(original)).toBe(false);
    expect(fs.existsSync(thumb)).toBe(false);
    expect(getPhoto(dto.id)).toBeNull();
  });
});
