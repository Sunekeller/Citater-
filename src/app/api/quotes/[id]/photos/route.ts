import { api, HttpError, json, readJson } from "@/lib/api";
import { addPhoto, reorderPhotos } from "@/lib/photos";
import { MAX_UPLOAD_BYTES } from "@/lib/config";

type P = { id: string };

// Billedbehandling (især HEIC) må gerne tage lidt tid.
export const maxDuration = 60;

/** Upload af ét billede. Filen sendes som selve request-body'en. */
export const POST = api<P>(async (req, _user, { id }) => {
  const tooBig = new HttpError(413, "Billedet er for stort (maks. 30 MB).");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES) throw tooBig;
  if (!req.body) throw new HttpError(400, "Der mangler et billede.");

  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_UPLOAD_BYTES) {
      await reader.cancel();
      throw tooBig;
    }
    chunks.push(value);
  }
  if (size === 0) throw new HttpError(400, "Der mangler et billede.");
  const photo = await addPhoto(id, Buffer.concat(chunks));
  return json({ photo }, 201);
});

/** Ny rækkefølge: { order: [billed-id, …] } */
export const PUT = api<P>(async (req, _user, { id }) => {
  const body = await readJson(req);
  reorderPhotos(id, body.order);
  return json({ ok: true });
});
