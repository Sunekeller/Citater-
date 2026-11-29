import { daysInMonth, parseDate } from "./dates";

export type Age = { years: number; months: number; days: number };

/**
 * Alder på en given dato, i hele år og måneder (+ dage siden seneste månedsdag).
 * Beregnes altid ud fra fødselsdato og citatets dato – gemmes aldrig.
 * Returnerer null, hvis datoen ligger før fødslen.
 */
export function ageAt(birthDate: string, date: string): Age | null {
  if (date < birthDate) return null;
  const b = parseDate(birthDate);
  const d = parseDate(date);

  let total = (d.y - b.y) * 12 + (d.m - b.m);
  // Er barnet født d. 31., regnes månedsdagen som nået på månedens sidste dag.
  if (d.d < Math.min(b.d, daysInMonth(d.y, d.m))) total -= 1;

  // Datoen for den seneste "månedsdag".
  const idx = b.m - 1 + total;
  const ay = b.y + Math.floor(idx / 12);
  const am = (idx % 12) + 1;
  const ad = Math.min(b.d, daysInMonth(ay, am));
  const days = Math.round((Date.UTC(d.y, d.m - 1, d.d) - Date.UTC(ay, am - 1, ad)) / 86_400_000);

  return { years: Math.floor(total / 12), months: total % 12, days };
}

/** "2 år 7 mdr.", "2 år", "7 mdr.", "1 md.", "12 dage" */
export function formatAge(age: Age | null): string {
  if (!age) return "";
  const parts: string[] = [];
  if (age.years > 0) parts.push(`${age.years} år`);
  if (age.months > 0) parts.push(age.months === 1 ? "1 md." : `${age.months} mdr.`);
  if (parts.length === 0) {
    if (age.days === 0) return "nyfødt";
    return age.days === 1 ? "1 dag" : `${age.days} dage`;
  }
  return parts.join(" ");
}

export function ageLabel(birthDate: string, date: string): string {
  return formatAge(ageAt(birthDate, date));
}
