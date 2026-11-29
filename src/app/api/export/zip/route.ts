import { Readable } from "node:stream";
import { api } from "@/lib/api";
import { createExportZip, exportFileName } from "@/lib/export";

export const maxDuration = 300;

/** Fuld backup: data.json + alle billeder i én zip. */
export const GET = api(async () => {
  const { stream } = createExportZip();
  return new Response(Readable.toWeb(Readable.from(stream)) as ReadableStream, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${exportFileName()}"`,
      "Cache-Control": "no-store",
    },
  });
});
