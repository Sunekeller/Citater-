import { Readable } from "node:stream";
import { api, HttpError } from "@/lib/api";
import { createPdf, pdfFileName } from "@/lib/pdf";

export const maxDuration = 300;

/** PDF i A5: ?aar=2026 for ét år, ellers hele samlingen. */
export const GET = api(async (req) => {
  const raw = req.nextUrl.searchParams.get("aar");
  let year: number | undefined;
  if (raw) {
    year = Number(raw);
    if (!Number.isInteger(year) || year < 1900 || year > 2200) throw new HttpError(400, "Ugyldigt år.");
  }
  const doc = createPdf({ year });
  return new Response(Readable.toWeb(doc as unknown as Readable) as ReadableStream, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${pdfFileName({ year })}"`,
      "Cache-Control": "no-store",
    },
  });
});
