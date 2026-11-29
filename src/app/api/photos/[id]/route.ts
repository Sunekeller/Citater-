import fs from "node:fs/promises";
import { api, HttpError, json } from "@/lib/api";
import { deletePhoto, getPhoto } from "@/lib/photos";
import { photoFile } from "@/lib/photo-store";

type P = { id: string };

/** Billeder serveres kun gennem appen, efter login-tjek – aldrig som statiske filer. */
export const GET = api<P>(async (req, _user, { id }) => {
  const photo = getPhoto(id);
  if (!photo) throw new HttpError(404, "Billedet findes ikke.");
  const thumb = req.nextUrl.searchParams.get("s") === "thumb";
  let data: Buffer;
  try {
    data = await fs.readFile(photoFile(thumb ? photo.thumbPath : photo.originalPath));
  } catch {
    throw new HttpError(404, "Billedfilen mangler.");
  }
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(data.length),
      // Indholdet for et billed-id ændrer sig aldrig. "private": må kun caches i brugerens egen browser.
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
});

export const DELETE = api<P>(async (_req, _user, { id }) => {
  deletePhoto(id);
  return json({ ok: true });
});
