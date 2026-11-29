import path from "node:path";

/** Al konfiguration læses fra miljøvariabler. Læses dynamisk, så tests kan skifte DATA_DIR. */
export function dataDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR || "./data");
}
export function dbPath(): string {
  return path.join(dataDir(), "guldkorn.db");
}
export function photosDir(): string {
  return path.join(dataDir(), "photos");
}
export function tmpDir(): string {
  return path.join(dataDir(), "tmp");
}
export function appTimeZone(): string {
  return process.env.APP_TIMEZONE || "Europe/Copenhagen";
}
export function cookieSecure(): boolean {
  const v = process.env.COOKIE_SECURE;
  if (v === "false" || v === "0") return false;
  if (v === "true" || v === "1") return true;
  return process.env.NODE_ENV === "production";
}
export function appUrl(): string {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}
export function smtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST);
}

export const SESSION_COOKIE = "guldkorn_session";
export const SESSION_DAYS = 90;
export const TRASH_DAYS = 30;
export const PAGE_SIZE = 30;
export const MAX_PHOTOS = 5;
export const MAX_UPLOAD_BYTES = 30 * 1024 * 1024;
export const PHOTO_MAX_PX = 2000;
export const THUMB_PX = 400;
