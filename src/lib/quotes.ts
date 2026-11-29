import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "./db";
import { HttpError } from "./errors";
import { addYears, isValidDate } from "./dates";
import { ageAt } from "./age";
import { normalizeTags } from "./tags";
import { buildSearchText, likePattern, searchTerms } from "./search";
import { PAGE_SIZE, TRASH_DAYS } from "./config";
import { removePhotoFiles } from "./photo-store";
import type { Filters } from "./filters";
import type { ChildDTO, QuoteDTO, TagInfo } from "./types";

const { quotes, photos, users, children, tagIcons } = schema;

export const MAX_TEXT_LENGTH = 5000;
export const MAX_CONTEXT_LENGTH = 200;

const hasPhotos = sql`EXISTS (SELECT 1 FROM "photo" p WHERE p."quote_id" = ${quotes.id})`;
/** Et citat uden tekst og uden billeder er et halvfærdigt upload og vises aldrig. */
const notEmpty = sql`(${quotes.text} <> '' OR ${hasPhotos})`;
const active = and(isNull(quotes.deletedAt), notEmpty)!;
const newestFirst = [desc(quotes.saidAt), desc(quotes.createdAt), desc(quotes.id)];

export function nowIso(): string {
  return new Date().toISOString();
}

/** v1 har ét barn. Datamodellen tillader flere, men UI'et bruger altid det første. */
export function getChild(): ChildDTO {
  const child = getDb().select().from(children).orderBy(asc(children.name)).limit(1).get();
  if (!child) throw new HttpError(500, "Der er ikke oprettet et barn endnu. Kør seed-scriptet.");
  return child;
}

function hydrate(rows: (typeof quotes.$inferSelect)[]): QuoteDTO[] {
  if (rows.length === 0) return [];
  const db = getDb();
  const ids = rows.map((r) => r.id);
  const photoRows = db
    .select()
    .from(photos)
    .where(inArray(photos.quoteId, ids))
    .orderBy(asc(photos.sortOrder), asc(photos.createdAt))
    .all();
  const names = new Map(db.select({ id: users.id, name: users.displayName }).from(users).all().map((u) => [u.id, u.name]));
  return rows.map((r) => ({
    id: r.id,
    text: r.text,
    saidAt: r.saidAt,
    context: r.context,
    tags: r.tags ?? [],
    isFavorite: r.isFavorite,
    deletedAt: r.deletedAt,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    createdBy: { id: r.createdBy, name: names.get(r.createdBy) ?? "Ukendt" },
    photos: photoRows
      .filter((p) => p.quoteId === r.id)
      .map((p) => ({ id: p.id, width: p.width, height: p.height, sortOrder: p.sortOrder, takenAt: p.takenAt })),
  }));
}

function filterConditions(f: Filters, birthDate: string): SQL[] {
  const c: SQL[] = [active];
  if (f.year !== undefined) {
    c.push(gte(quotes.saidAt, `${f.year}-01-01`), lt(quotes.saidAt, `${f.year + 1}-01-01`));
  }
  if (f.age !== undefined) {
    c.push(gte(quotes.saidAt, addYears(birthDate, f.age)), lt(quotes.saidAt, addYears(birthDate, f.age + 1)));
  }
  if (f.tag) c.push(sql`EXISTS (SELECT 1 FROM json_each(${quotes.tags}) j WHERE j.value = ${f.tag})`);
  if (f.withPhotos) c.push(hasPhotos);
  if (f.favorite) c.push(eq(quotes.isFavorite, true));
  for (const term of searchTerms(f.q ?? "")) {
    c.push(sql`${quotes.searchText} LIKE ${likePattern(term)} ESCAPE '\\'`);
  }
  return c;
}

export function listQuotes(
  f: Filters,
  opts: { offset?: number; limit?: number } = {},
): { items: QuoteDTO[]; total: number } {
  const db = getDb();
  const where = and(...filterConditions(f, getChild().birthDate));
  const limit = Math.min(Math.max(opts.limit ?? PAGE_SIZE, 1), 100);
  const offset = Math.max(opts.offset ?? 0, 0);
  const rows = db
    .select()
    .from(quotes)
    .where(where)
    .orderBy(...newestFirst)
    .limit(limit)
    .offset(offset)
    .all();
  const total = db.select({ n: sql<number>`count(*)` }).from(quotes).where(where).get()?.n ?? 0;
  return { items: hydrate(rows), total };
}

/** Alle aktive citater i kronologisk rækkefølge (ældste først) – bruges til PDF. */
export function listChronological(year?: number): QuoteDTO[] {
  const c: SQL[] = [active];
  if (year !== undefined) c.push(gte(quotes.saidAt, `${year}-01-01`), lt(quotes.saidAt, `${year + 1}-01-01`));
  const rows = getDb()
    .select()
    .from(quotes)
    .where(and(...c))
    .orderBy(asc(quotes.saidAt), asc(quotes.createdAt), asc(quotes.id))
    .all();
  return hydrate(rows);
}

export function getQuote(id: string, opts: { includeDeleted?: boolean } = {}): QuoteDTO | null {
  const row = getDb().select().from(quotes).where(eq(quotes.id, id)).get();
  if (!row) return null;
  if (row.deletedAt && !opts.includeDeleted) return null;
  return hydrate([row])[0];
}

export type QuoteInput = {
  text?: unknown;
  saidAt?: unknown;
  context?: unknown;
  tags?: unknown;
  isFavorite?: unknown;
};

function cleanText(v: unknown): string {
  if (typeof v !== "string") return "";
  return v.replace(/\r\n?/g, "\n").trim().slice(0, MAX_TEXT_LENGTH);
}

function cleanContext(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim().slice(0, MAX_CONTEXT_LENGTH);
  return s || null;
}

/**
 * Opretter et citat. Teksten må kun være tom, hvis klienten lover, at der følger billeder
 * (citatet gemmes altid først, billederne uploades bagefter).
 */
export function createQuote(userId: string, input: QuoteInput, opts: { photosPending?: boolean } = {}): QuoteDTO {
  const text = cleanText(input.text);
  if (!text && !opts.photosPending) throw new HttpError(400, "Skriv et citat eller vedhæft mindst ét billede.");
  if (!isValidDate(input.saidAt)) throw new HttpError(400, "Vælg en gyldig dato.");
  const context = cleanContext(input.context);
  const tags = normalizeTags(input.tags);
  const now = nowIso();
  const id = crypto.randomUUID();
  getDb()
    .insert(quotes)
    .values({
      id,
      childId: getChild().id,
      createdBy: userId,
      text,
      saidAt: input.saidAt,
      context,
      tags,
      isFavorite: input.isFavorite === true,
      createdAt: now,
      updatedAt: now,
      searchText: buildSearchText(text, context, tags),
    })
    .run();
  return getQuote(id)!;
}

export function updateQuote(id: string, input: QuoteInput): QuoteDTO {
  const db = getDb();
  const current = db.select().from(quotes).where(eq(quotes.id, id)).get();
  if (!current || current.deletedAt) throw new HttpError(404, "Citatet findes ikke.");

  const text = input.text !== undefined ? cleanText(input.text) : current.text;
  const context = input.context !== undefined ? cleanContext(input.context) : current.context;
  const tags = input.tags !== undefined ? normalizeTags(input.tags) : (current.tags ?? []);
  let saidAt = current.saidAt;
  if (input.saidAt !== undefined) {
    if (!isValidDate(input.saidAt)) throw new HttpError(400, "Vælg en gyldig dato.");
    saidAt = input.saidAt;
  }
  if (!text && countPhotos(id) === 0) {
    throw new HttpError(400, "Skriv et citat eller behold mindst ét billede.");
  }
  db.update(quotes)
    .set({
      text,
      context,
      tags,
      saidAt,
      isFavorite: typeof input.isFavorite === "boolean" ? input.isFavorite : current.isFavorite,
      updatedAt: nowIso(),
      searchText: buildSearchText(text, context, tags),
    })
    .where(eq(quotes.id, id))
    .run();
  return getQuote(id)!;
}

export function countPhotos(quoteId: string): number {
  return (
    getDb().select({ n: sql<number>`count(*)` }).from(photos).where(eq(photos.quoteId, quoteId)).get()?.n ?? 0
  );
}

/** Flytter et citat til papirkurven. */
export function softDeleteQuote(id: string): void {
  const res = getDb()
    .update(quotes)
    .set({ deletedAt: nowIso() })
    .where(and(eq(quotes.id, id), isNull(quotes.deletedAt)))
    .run();
  if (res.changes === 0) throw new HttpError(404, "Citatet findes ikke.");
}

export function restoreQuote(id: string): void {
  const res = getDb()
    .update(quotes)
    .set({ deletedAt: null })
    .where(and(eq(quotes.id, id), isNotNull(quotes.deletedAt)))
    .run();
  if (res.changes === 0) throw new HttpError(404, "Citatet ligger ikke i papirkurven.");
}

/** Sletter et citat og dets billedfiler permanent. */
export function hardDeleteQuote(id: string): void {
  const db = getDb();
  const files = db.select().from(photos).where(eq(photos.quoteId, id)).all();
  const res = db.delete(quotes).where(eq(quotes.id, id)).run(); // billed-rækker følger med (cascade)
  if (res.changes === 0) throw new HttpError(404, "Citatet findes ikke.");
  for (const p of files) removePhotoFiles(p);
}

/** Rydder papirkurven for citater ældre end 30 dage samt tomme rester efter fejlede uploads. */
export function purgeExpired(now: Date = new Date()): number {
  const db = getDb();
  const trashLimit = new Date(now.getTime() - TRASH_DAYS * 86_400_000).toISOString();
  const orphanLimit = new Date(now.getTime() - 86_400_000).toISOString();
  const doomed = db
    .select({ id: quotes.id })
    .from(quotes)
    .where(
      sql`(${quotes.deletedAt} IS NOT NULL AND ${quotes.deletedAt} < ${trashLimit})
          OR (${quotes.text} = '' AND NOT ${hasPhotos} AND ${quotes.createdAt} < ${orphanLimit})`,
    )
    .all();
  for (const q of doomed) hardDeleteQuote(q.id);
  return doomed.length;
}

export function listTrash(): QuoteDTO[] {
  const rows = getDb()
    .select()
    .from(quotes)
    .where(and(isNotNull(quotes.deletedAt), notEmpty))
    .orderBy(desc(quotes.deletedAt))
    .all();
  return hydrate(rows);
}

export function trashCount(): number {
  return (
    getDb()
      .select({ n: sql<number>`count(*)` })
      .from(quotes)
      .where(and(isNotNull(quotes.deletedAt), notEmpty))
      .get()?.n ?? 0
  );
}

/** Citater fra samme dato i tidligere år. */
export function onThisDay(today: string): QuoteDTO[] {
  const rows = getDb()
    .select()
    .from(quotes)
    .where(and(active, sql`substr(${quotes.saidAt}, 6, 5) = ${today.slice(5)}`, lt(quotes.saidAt, `${today.slice(0, 4)}-01-01`)))
    .orderBy(...newestFirst)
    .all();
  return hydrate(rows);
}

export function randomQuote(excludeId?: string): QuoteDTO | null {
  const db = getDb();
  const pick = (where: SQL) =>
    db
      .select()
      .from(quotes)
      .where(where)
      .orderBy(sql`random()`)
      .limit(1)
      .get();
  const row = (excludeId && pick(and(active, sql`${quotes.id} <> ${excludeId}`)!)) || pick(active);
  return row ? hydrate([row])[0] : null;
}

export function listTags(): TagInfo[] {
  const db = getDb();
  const rows = db.all<{ tag: string; count: number }>(
    sql`SELECT j.value AS tag, count(*) AS count
        FROM "quote" q, json_each(q."tags") j
        WHERE q."deleted_at" IS NULL
        GROUP BY j.value
        ORDER BY count DESC, tag ASC`,
  );
  const icons = emojiMap();
  return rows.map((r) => ({ tag: r.tag, count: r.count, emoji: icons[r.tag] ?? null }));
}

export function emojiMap(): Record<string, string> {
  return Object.fromEntries(getDb().select().from(tagIcons).all().map((t) => [t.tag, t.emoji]));
}

export function setTagEmoji(tag: string, emoji: string | null): void {
  const db = getDb();
  const clean = (emoji ?? "").trim();
  if (!clean) {
    db.delete(tagIcons).where(eq(tagIcons.tag, tag)).run();
    return;
  }
  // Ét ikon: højst ét synligt tegn (emoji kan bestå af flere kodepunkter).
  const first = [...new Intl.Segmenter("da", { granularity: "grapheme" }).segment(clean)][0]?.segment ?? "";
  if (!first || first.length > 16) throw new HttpError(400, "Vælg en enkelt emoji.");
  db.insert(tagIcons).values({ tag, emoji: first }).onConflictDoUpdate({ target: tagIcons.tag, set: { emoji: first } }).run();
}

/** Valgmuligheder til filtrene: år og aldre (hele år), der faktisk findes citater for. */
export function filterOptions(): { years: number[]; ages: number[] } {
  const db = getDb();
  const birth = getChild().birthDate;
  const years = db
    .all<{ y: string }>(
      sql`SELECT DISTINCT substr(q."said_at", 1, 4) AS y FROM "quote" q WHERE q."deleted_at" IS NULL ORDER BY y DESC`,
    )
    .map((r) => Number(r.y));
  const range = db.get<{ min: string | null; max: string | null }>(
    sql`SELECT min(q."said_at") AS min, max(q."said_at") AS max FROM "quote" q WHERE q."deleted_at" IS NULL`,
  );
  const ages: number[] = [];
  if (range?.min && range.max) {
    const from = ageAt(birth, range.min)?.years ?? 0;
    const to = ageAt(birth, range.max)?.years ?? 0;
    for (let a = to; a >= from; a--) ages.push(a);
  }
  return { years, ages };
}

export function quoteCount(): number {
  return getDb().select({ n: sql<number>`count(*)` }).from(quotes).where(active).get()?.n ?? 0;
}
