import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { getChild, listChronological } from "./quotes";
import { getDb, schema } from "./db";
import { photoFile } from "./photo-store";
import { ageLabel } from "./age";
import { formatDate, formatMonth, monthEnd, monthKey, parseDate } from "./dates";
import type { QuoteDTO } from "./types";

/**
 * PDF-eksport i A5, tænkt som trykklar fotobog: forside, månedsoverskrifter,
 * citater i kronologisk rækkefølge og billeder inline.
 */

const PAGE = { width: 419.53, height: 595.28 }; // A5 i punkter
const MARGIN = { top: 50, bottom: 56, left: 44, right: 44 };
const CONTENT_W = PAGE.width - MARGIN.left - MARGIN.right;
const CONTENT_H = PAGE.height - MARGIN.top - MARGIN.bottom;

const INK = "#2f2520";
const MUTED = "#7a6a5e";
const GOLD = "#c98e12";

const QUOTE_SIZE = 13.5;
const QUOTE_GAP = 3.5;
const META_SIZE = 9.5;
const GAP_AFTER_QUOTE = 26;
const IMG_GAP = 8;

function fontPath(name: string): string {
  return path.join(process.cwd(), "assets", "fonts", name);
}

/**
 * Skrifttypen dækker vesteuropæiske tegn. Alt andet (fx emoji) fjernes,
 * så der ikke kommer tomme firkanter i den trykte bog.
 */
export function printable(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[^\n -~ -ÿıŒœˆ˚˜–—‘-„•…‰‹›€™−]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .trim();
}

type Img = { file: string; width: number; height: number };
type Box = { img: Img; x: number; w: number; h: number };
type Row = { boxes: Box[]; height: number };

/** Lægger billeder ud i rækker: ét billede alene i stor størrelse, ellers to pr. række. */
function layoutImages(images: Img[]): Row[] {
  const rows: Row[] = [];
  const fit = (img: Img, maxW: number, maxH: number) => {
    const s = Math.min(maxW / img.width, maxH / img.height);
    return { w: img.width * s, h: img.height * s };
  };
  for (let i = 0; i < images.length; ) {
    const remaining = images.length - i;
    if (remaining === 1 || (images.length % 2 === 1 && i === 0)) {
      // Alene må billedet fylde godt; sammen med flere holdes det nede, så citatet kan være på én side.
      const s = fit(images[i], CONTENT_W, images.length === 1 ? 300 : 236);
      rows.push({ boxes: [{ img: images[i], x: MARGIN.left + (CONTENT_W - s.w) / 2, ...s }], height: s.h });
      i += 1;
    } else {
      const cell = (CONTENT_W - IMG_GAP) / 2;
      const a = fit(images[i], cell, 170);
      const b = fit(images[i + 1], cell, 170);
      const h = Math.max(a.h, b.h);
      rows.push({
        boxes: [
          { img: images[i], x: MARGIN.left + (cell - a.w) / 2, ...a },
          { img: images[i + 1], x: MARGIN.left + cell + IMG_GAP + (cell - b.w) / 2, ...b },
        ],
        height: h,
      });
      i += 2;
    }
  }
  return rows;
}

export type PdfOptions = { year?: number };

export function pdfFileName(opts: PdfOptions): string {
  return opts.year ? `guldkorn-${opts.year}.pdf` : "guldkorn-hele-samlingen.pdf";
}

/** Bygger PDF'en og returnerer dokumentet som en læsbar stream (allerede afsluttet). */
export function createPdf(opts: PdfOptions = {}): PDFKit.PDFDocument {
  const child = getChild();
  const quotes = listChronological(opts.year);
  const paths = new Map(
    getDb().select({ id: schema.photos.id, path: schema.photos.originalPath }).from(schema.photos).all().map((p) => [p.id, p.path]),
  );

  const doc = new PDFDocument({
    size: [PAGE.width, PAGE.height],
    margins: MARGIN,
    bufferPages: true,
    autoFirstPage: false,
    info: {
      Title: `Guldkorn – ${child.name}${opts.year ? ` – ${opts.year}` : ""}`,
      Subject: "Citater og billeder",
      Creator: "Guldkorn",
    },
  });
  doc.registerFont("serif", fontPath("fraunces-latin-400-normal.woff"));
  doc.registerFont("serif-bold", fontPath("fraunces-latin-600-normal.woff"));
  doc.registerFont("serif-italic", fontPath("fraunces-latin-400-italic.woff"));

  // ---------- Forside ----------
  doc.addPage();
  const years = quotes.map((q) => parseDate(q.saidAt).y);
  const span =
    opts.year !== undefined
      ? String(opts.year)
      : years.length === 0
        ? ""
        : years[0] === years[years.length - 1]
          ? String(years[0])
          : `${years[0]}–${years[years.length - 1]}`;
  const cx = PAGE.width / 2;
  drawGrain(doc, cx, 190, 1.6);
  doc.font("serif-bold").fontSize(40).fillColor(INK).text("Guldkorn", MARGIN.left, 232, { width: CONTENT_W, align: "center" });
  doc.font("serif-italic").fontSize(17).fillColor(MUTED).text(`fra ${printable(child.name)}`, { width: CONTENT_W, align: "center" });
  if (span) {
    doc.moveDown(1.4);
    doc.font("serif").fontSize(15).fillColor(GOLD).text(span, { width: CONTENT_W, align: "center", characterSpacing: 2 });
  }

  // ---------- Indhold ----------
  doc.addPage();
  const bottom = PAGE.height - MARGIN.bottom;
  const ensure = (h: number) => {
    if (doc.y + h > bottom) doc.addPage();
  };

  if (quotes.length === 0) {
    doc.font("serif-italic").fontSize(13).fillColor(MUTED).text(
      opts.year ? `Der er ingen guldkorn fra ${opts.year} endnu.` : "Der er ingen guldkorn endnu.",
      MARGIN.left,
      PAGE.height / 2 - 20,
      { width: CONTENT_W, align: "center" },
    );
  }

  let currentMonth = "";
  for (const q of quotes) {
    const block = measure(doc, q, child.birthDate, paths);
    const newMonth = monthKey(q.saidAt) !== currentMonth;
    const headingH = newMonth ? 58 : 0;
    const atTop = doc.y <= MARGIN.top + 1;

    // Hold citatet samlet på én side, hvis det overhovedet kan være der.
    const needed = Math.min(headingH + block.total, CONTENT_H);
    if (!atTop && doc.y + needed > bottom) doc.addPage();

    if (newMonth) {
      currentMonth = monthKey(q.saidAt);
      drawMonthHeading(doc, q.saidAt, child.birthDate);
    }

    if (block.text) {
      doc.font("serif").fontSize(QUOTE_SIZE).fillColor(INK).text(block.text, MARGIN.left, doc.y, {
        width: CONTENT_W,
        lineGap: QUOTE_GAP,
      });
      doc.y += 8;
    }
    for (const row of block.rows) {
      ensure(row.height + 4);
      const y = doc.y;
      for (const b of row.boxes) {
        const top = y + (row.height - b.h) / 2;
        doc.save();
        doc.roundedRect(b.x, top, b.w, b.h, 3).clip();
        try {
          doc.image(b.img.file, b.x, top, { width: b.w, height: b.h });
        } catch {
          doc.rect(b.x, top, b.w, b.h).fill("#eee6d8");
        }
        doc.restore();
      }
      doc.y = y + row.height + IMG_GAP;
      doc.x = MARGIN.left;
    }
    ensure(block.metaH);
    doc.font("serif-italic").fontSize(META_SIZE).fillColor(MUTED).text(block.meta, MARGIN.left, doc.y + 1, {
      width: CONTENT_W,
      lineGap: 1.5,
    });
    doc.y += GAP_AFTER_QUOTE;
  }

  // ---------- Sidetal (ikke på forsiden) ----------
  const range = doc.bufferedPageRange();
  for (let i = 1; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    doc.page.margins.bottom = 0; // ellers laver PDFKit en ny side, når der skrives i bundmargenen
    doc.font("serif").fontSize(8.5).fillColor(MUTED).text(String(i), MARGIN.left, PAGE.height - 34, {
      width: CONTENT_W,
      align: "center",
      lineBreak: false,
    });
  }
  doc.end();
  return doc;
}

function measure(doc: PDFKit.PDFDocument, q: QuoteDTO, birthDate: string, paths: Map<string, string>) {
  const text = printable(q.text);
  const context = q.context ? printable(q.context) : "";
  const meta = [formatDate(q.saidAt), ageLabel(birthDate, q.saidAt), context].filter(Boolean).join("  ·  ");
  const images: Img[] = [];
  for (const p of q.photos) {
    const file = photoFile(paths.get(p.id) ?? `${p.id}.jpg`);
    if (fs.existsSync(file) && p.width > 0 && p.height > 0) images.push({ file, width: p.width, height: p.height });
  }
  const rows = layoutImages(images);
  const textH = text
    ? doc.font("serif").fontSize(QUOTE_SIZE).heightOfString(text, { width: CONTENT_W, lineGap: QUOTE_GAP }) + 8
    : 0;
  const rowsH = rows.reduce((sum, r) => sum + r.height + IMG_GAP, 0);
  const metaH = doc.font("serif-italic").fontSize(META_SIZE).heightOfString(meta, { width: CONTENT_W, lineGap: 1.5 }) + 2;
  return { text, meta, rows, metaH, total: textH + rowsH + metaH };
}

function drawMonthHeading(doc: PDFKit.PDFDocument, date: string, birthDate: string): void {
  const { y, m } = parseDate(date);
  const atTop = doc.y <= MARGIN.top + 1;
  if (!atTop) doc.y += 6;
  const top = doc.y;
  doc.font("serif-bold").fontSize(16).fillColor(INK).text(formatMonth(y, m), MARGIN.left, top, { width: CONTENT_W, lineBreak: false });
  const age = ageLabel(birthDate, monthEnd(y, m));
  if (age) {
    doc.font("serif-italic").fontSize(10).fillColor(MUTED).text(age, MARGIN.left, top + 5, { width: CONTENT_W, align: "right", lineBreak: false });
  }
  const ruleY = top + 25;
  doc.moveTo(MARGIN.left, ruleY).lineTo(MARGIN.left + CONTENT_W, ruleY).lineWidth(0.8).strokeColor(GOLD).stroke();
  doc.x = MARGIN.left;
  doc.y = ruleY + 16;
}

/** Lille ornament: tre gyldne korn. */
function drawGrain(doc: PDFKit.PDFDocument, cx: number, cy: number, scale: number): void {
  const grain = (dx: number, dy: number, angle: number) => {
    doc.save();
    doc.translate(cx + dx * scale, cy + dy * scale).rotate(angle);
    doc.ellipse(0, 0, 4.2 * scale, 8.5 * scale).fill(GOLD);
    doc.restore();
  };
  grain(-11, 3, -28);
  grain(0, -3, 0);
  grain(11, 3, 28);
}
