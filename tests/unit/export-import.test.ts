import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildExportData, writeExportZip, type ExportData } from "@/lib/export";
import { importFromFile } from "@/lib/import";
import { createQuote, listQuotes, setTagEmoji, softDeleteQuote, updateQuote, getChild } from "@/lib/quotes";
import { addPhoto, reorderPhotos } from "@/lib/photos";
import { photosDir } from "@/lib/config";
import { getDb, schema } from "@/lib/db";
import { cleanup, fixture, freshInstall, seedBasics, useInstall } from "./helpers";

const dirs: string[] = [];
afterAll(() => cleanup(...dirs));

/** Det indhold, der skal være ens efter en rundtur (alt undtagen eksporttidspunkt og interne id'er for bruger/barn). */
function comparable(d: ExportData) {
  const userEmail = new Map(d.users.map((u) => [u.id, u.email]));
  return {
    users: d.users.map((u) => ({ email: u.email, displayName: u.displayName })).sort((a, b) => a.email.localeCompare(b.email)),
    children: d.children.map((c) => ({ name: c.name, birthDate: c.birthDate })),
    tagIcons: d.tagIcons,
    quotes: d.quotes.map((q) => ({ ...q, childId: "barn", createdBy: userEmail.get(q.createdBy) })),
  };
}

function photoBytes(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fs.readdirSync(photosDir()).sort()) {
    if (!f.endsWith("_thumb.jpg")) out[f] = fs.readFileSync(path.join(photosDir(), f)).toString("base64");
  }
  return out;
}

describe("eksport og import", () => {
  it("giver samme indhold i en ny, tom installation (rundtur)", async () => {
    // ---------- Installation A ----------
    const a = freshInstall("export-a");
    dirs.push(a);
    const { mor, far } = seedBasics({ birthDate: "2024-04-01" });

    const q1 = createQuote(mor.id, {
      text: "Månen er gået i stykker",
      saidAt: "2026-10-20",
      context: "på altanen en aften",
      tags: ["måne", "aften"],
      isFavorite: true,
    });
    const p1 = await addPhoto(q1.id, fixture("foto-exif.jpg"));
    const p2 = await addPhoto(q1.id, fixture("iphone.heic"));
    const p3 = await addPhoto(q1.id, fixture("skilt.webp"));
    reorderPhotos(q1.id, [p3.id, p1.id, p2.id]);

    createQuote(far.id, { text: "Flere linjer\nmed æøå og “citationstegn” 🚗", saidAt: "2025-07-10", tags: ["bil"] });
    const kunBillede = createQuote(far.id, { text: "", saidAt: "2026-05-01" }, { photosPending: true });
    await addPhoto(kunBillede.id, fixture("tegning.png"));
    const slettet = createQuote(mor.id, { text: "Ligger i papirkurven", saidAt: "2026-01-01" });
    softDeleteQuote(slettet.id);
    updateQuote(q1.id, { context: "på altanen en sen aften" });
    setTagEmoji("bil", "🚗");
    setTagEmoji("måne", "🌙");

    const before = buildExportData();
    const beforePhotos = photoBytes();
    expect(before.quotes).toHaveLength(4);
    expect(Object.keys(beforePhotos)).toHaveLength(4);

    const zipFile = path.join(a, "eksport.zip");
    await writeExportZip(fs.createWriteStream(zipFile));
    expect(fs.statSync(zipFile).size).toBeGreaterThan(10_000);

    // ---------- Installation B: ny og tom, seedet med de samme to brugere og barn ----------
    const b = freshInstall("export-b");
    dirs.push(b);
    seedBasics({ birthDate: "2024-04-01" });
    expect(listQuotes({}).total).toBe(0);

    const result = await importFromFile(zipFile);
    expect(result).toMatchObject({ quotesAdded: 4, quotesSkipped: 0, photosAdded: 4, photosMissing: 0, usersCreated: 0 });
    expect(result.warnings).toEqual([]);

    const after = buildExportData();
    expect(comparable(after)).toEqual(comparable(before));
    // Billedfilerne er byte-for-byte de samme, og der er lavet nye thumbnails.
    expect(photoBytes()).toEqual(beforePhotos);
    expect(fs.readdirSync(photosDir()).filter((f) => f.endsWith("_thumb.jpg"))).toHaveLength(4);

    // Søgning, papirkurv, favoritter og rækkefølge virker som før.
    expect(listQuotes({ q: "måne" }).total).toBe(1);
    expect(listQuotes({}).total).toBe(3);
    expect(listQuotes({ favorite: true }).items[0].photos.map((p) => p.id)).toEqual([p3.id, p1.id, p2.id]);
    expect(listQuotes({ q: "bil" }).items[0].createdBy.name).toBe("Far");

    // Import nummer to er harmløs: intet bliver dubleret.
    const again = await importFromFile(zipFile);
    expect(again).toMatchObject({ quotesAdded: 0, quotesSkipped: 4, photosAdded: 0 });
    expect(comparable(buildExportData())).toEqual(comparable(before));

    // ---------- Installation C: helt uden brugere på forhånd ----------
    const c = freshInstall("export-c");
    dirs.push(c);
    getDb().insert(schema.children).values({ id: crypto.randomUUID(), name: "Aksel", birthDate: "2024-05-05" }).run();
    const r3 = await importFromFile(zipFile);
    expect(r3.quotesAdded).toBe(4);
    expect(r3.usersCreated).toBe(2);
    expect(r3.warnings.some((w) => w.includes("Fødselsdatoen"))).toBe(true);
    expect(getChild().birthDate).toBe("2024-05-05"); // installationens egne oplysninger bevares
    expect(listQuotes({ q: "bil" }).items[0].createdBy.name).toBe("Far");

    // Tilbage i A er intet ændret af eksporten.
    useInstall(a);
    expect(comparable(buildExportData())).toEqual(comparable(before));
  });

  it("kan importere en ren data.json uden billeder", async () => {
    const a = freshInstall("json-a");
    dirs.push(a);
    const { mor } = seedBasics();
    createQuote(mor.id, { text: "Kun tekst", saidAt: "2026-03-03" });
    const medBillede = createQuote(mor.id, { text: "", saidAt: "2026-03-04" }, { photosPending: true });
    await addPhoto(medBillede.id, fixture("tegning.png"));
    const jsonFile = path.join(a, "data.json");
    fs.writeFileSync(jsonFile, JSON.stringify(buildExportData()));

    const b = freshInstall("json-b");
    dirs.push(b);
    seedBasics();
    const r = await importFromFile(jsonFile);
    expect(r).toMatchObject({ quotesAdded: 1, quotesSkipped: 1, photosMissing: 1 });
    expect(listQuotes({}).items.map((q) => q.text)).toEqual(["Kun tekst"]);
  });

  it("afviser filer, der ikke er en Guldkorn-eksport", async () => {
    const d = freshInstall("bad");
    dirs.push(d);
    seedBasics();
    const bad = path.join(d, "bad.json");
    fs.writeFileSync(bad, JSON.stringify({ hej: "verden" }));
    await expect(importFromFile(bad)).rejects.toThrow(/gyldig Guldkorn-eksport/);
    fs.writeFileSync(bad, "ikke json");
    await expect(importFromFile(bad)).rejects.toThrow(/gyldig Guldkorn-eksport/);
    fs.writeFileSync(bad, JSON.stringify({ ...buildExportData(), version: 99 }));
    await expect(importFromFile(bad)).rejects.toThrow(/nyere version/);
  });
});
