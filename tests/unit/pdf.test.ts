import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPdf, pdfFileName, printable } from "@/lib/pdf";
import { createQuote, softDeleteQuote } from "@/lib/quotes";
import { addPhoto } from "@/lib/photos";
import { cleanup, fixture, freshInstall, seedBasics } from "./helpers";

let dir: string;

function render(year?: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = createPdf({ year });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
}

const pageCount = (pdf: Buffer) => (pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;
const imageCount = (pdf: Buffer) => (pdf.toString("latin1").match(/\/Subtype \/Image\b/g) ?? []).length;

beforeAll(async () => {
  dir = freshInstall("pdf");
  const { mor } = seedBasics();
  const a = createQuote(mor.id, { text: "Månen er gået i stykker 🌙", saidAt: "2026-10-20", context: "på altanen" });
  await addPhoto(a.id, fixture("foto-exif.jpg"));
  await addPhoto(a.id, fixture("skilt.webp"));
  const b = createQuote(mor.id, { text: "", saidAt: "2026-05-01" }, { photosPending: true });
  await addPhoto(b.id, fixture("tegning.png"));
  createQuote(mor.id, { text: "Mere is!", saidAt: "2025-07-10" });
  // Mange korte citater, så der kommer flere sider.
  for (let i = 1; i <= 28; i++) {
    createQuote(mor.id, { text: `Citat nummer ${i} med æ, ø og å.\nOg en linje mere.`, saidAt: `2026-02-${String(i).padStart(2, "0")}` });
  }
  softDeleteQuote(createQuote(mor.id, { text: "Slettet", saidAt: "2026-03-01" }).id);
});
afterAll(() => cleanup(dir));

describe("PDF-eksport", () => {
  it("laver en gyldig PDF i A5 for ét år, med billederne inline", async () => {
    const pdf = await render(2026);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.subarray(-6).toString()).toContain("%%EOF");
    expect(pdf.toString("latin1")).toMatch(/\/MediaBox \[0 0 419\.53 595\.28\]/);
    expect(pageCount(pdf)).toBeGreaterThan(3); // forside + flere indholdssider
    expect(imageCount(pdf)).toBe(3);
  });

  it("tager kun det valgte år med – eller hele samlingen", async () => {
    const y2025 = await render(2025);
    expect(pageCount(y2025)).toBe(2); // forside + én side
    expect(imageCount(y2025)).toBe(0);
    const all = await render();
    expect(imageCount(all)).toBe(3);
    expect(all.length).toBeGreaterThan(y2025.length);
    const empty = await render(2001);
    expect(pageCount(empty)).toBe(2);
  });

  it("navngiver filen efter indholdet", () => {
    expect(pdfFileName({ year: 2026 })).toBe("guldkorn-2026.pdf");
    expect(pdfFileName({})).toBe("guldkorn-hele-samlingen.pdf");
  });

  it("beholder danske tegn og fjerner tegn, skrifttypen ikke har", () => {
    expect(printable("Æbler, øl og å – “sådan” 🚗!")).toBe("Æbler, øl og å – “sådan” !");
    expect(printable("linje 1\n  linje 2  ")).toBe("linje 1\nlinje 2");
  });
});
