/** Dato-hjælpere. Datoer for citater er rene kalenderdatoer i formatet YYYY-MM-DD. */

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDate(s: unknown): s is string {
  if (typeof s !== "string") return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1) return false;
  return d <= daysInMonth(y, mo);
}

export function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

export function parseDate(s: string): { y: number; m: number; d: number } {
  const m = DATE_RE.exec(s);
  if (!m) throw new Error(`Ugyldig dato: ${s}`);
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

function pad(n: number, len = 2): string {
  return String(n).padStart(len, "0");
}

export function toDateString(y: number, m: number, d: number): string {
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

/** Dags dato i en given tidszone (server). */
export function todayInZone(timeZone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Dags dato i browserens lokale tid (klient). */
export function todayLocal(now: Date = new Date()): string {
  return toDateString(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

const MONTHS = [
  "januar",
  "februar",
  "marts",
  "april",
  "maj",
  "juni",
  "juli",
  "august",
  "september",
  "oktober",
  "november",
  "december",
];

/** "4. november 2026" */
export function formatDate(s: string): string {
  const { y, m, d } = parseDate(s);
  return `${d}. ${MONTHS[m - 1]} ${y}`;
}

/** "November 2026" */
export function formatMonth(year: number, month1: number): string {
  const name = MONTHS[month1 - 1];
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`;
}

export function monthKey(s: string): string {
  return s.slice(0, 7);
}

/** Lægger hele år til en dato (29. februar bliver til 28. februar i ikke-skudår). */
export function addYears(s: string, years: number): string {
  const { y, m, d } = parseDate(s);
  const ny = y + years;
  return toDateString(ny, m, Math.min(d, daysInMonth(ny, m)));
}

export function addDays(s: string, days: number): string {
  const { y, m, d } = parseDate(s);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return toDateString(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** "2025:06:14 10:22:33" (EXIF) eller ISO → "2025-06-14". Returnerer null, hvis det ikke kan tolkes. */
export function exifToDate(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return toDateString(v.getFullYear(), v.getMonth() + 1, v.getDate());
  }
  if (typeof v !== "string") return null;
  const m = /^(\d{4})[:-](\d{2})[:-](\d{2})/.exec(v.trim());
  if (!m) return null;
  const s = `${m[1]}-${m[2]}-${m[3]}`;
  return isValidDate(s) ? s : null;
}

/** EXIF-tidsstempel → "2025-06-14T10:22:33" (lokal tid, uden zone). */
export function exifToTimestamp(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(v.trim());
  if (!m) return null;
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  if (!isValidDate(date)) return null;
  return `${date}T${m[4]}:${m[5]}:${m[6]}`;
}

/** Sidste dag i måneden – bruges som "alder i denne måned" i overskrifter. */
export function monthEnd(year: number, month1: number): string {
  return toDateString(year, month1, daysInMonth(year, month1));
}

/** "for 1 år siden" / "for 3 år siden" */
export function yearsAgoLabel(date: string, today: string): string {
  const n = parseDate(today).y - parseDate(date).y;
  return `For ${n} år siden`;
}
