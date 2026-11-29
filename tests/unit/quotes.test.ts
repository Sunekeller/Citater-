import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import {
  createQuote,
  filterOptions,
  getQuote,
  listQuotes,
  listTags,
  listTrash,
  onThisDay,
  purgeExpired,
  randomQuote,
  restoreQuote,
  softDeleteQuote,
  updateQuote,
} from "@/lib/quotes";
import { addPhoto, deletePhoto, reorderPhotos } from "@/lib/photos";
import { parseFilters, timelineHref } from "@/lib/filters";
import { cleanup, fixture, freshInstall, seedBasics } from "./helpers";

let dir: string;
let mor: { id: string };
let far: { id: string };

beforeAll(() => {
  dir = freshInstall("quotes");
  ({ mor, far } = seedBasics({ birthDate: "2024-04-01" }));
});
afterAll(() => cleanup(dir));

describe("citater", () => {
  it("kan gemmes med kun citat og dato", () => {
    const q = createQuote(mor.id, { text: "Jeg er ikke træt, jeg hviler bare øjnene", saidAt: "2026-11-04" });
    expect(q.text).toBe("Jeg er ikke træt, jeg hviler bare øjnene");
    expect(q.context).toBeNull();
    expect(q.tags).toEqual([]);
    expect(q.createdBy.name).toBe("Mor");
  });

  it("kræver tekst eller billede, og en gyldig dato", () => {
    expect(() => createQuote(mor.id, { text: "  ", saidAt: "2026-11-04" })).toThrow(/citat/);
    expect(() => createQuote(mor.id, { text: "Hej", saidAt: "2026-02-30" })).toThrow(/dato/);
    expect(() => createQuote(mor.id, { text: "Hej", saidAt: "i går" })).toThrow(/dato/);
  });

  it("normaliserer tags og kontekst ved gem", () => {
    const q = createQuote(far.id, {
      text: "Den er gået i stykker",
      saidAt: "2026-10-20",
      context: "  Kiggede på Månen\nfra altanen ",
      tags: ["Bedste", "bedste ", "AFTEN"],
    });
    expect(q.tags).toEqual(["bedste", "aften"]);
    expect(q.context).toBe("Kiggede på Månen fra altanen");
  });

  it("finder 'Månen' i konteksten ved søgning på 'måne'", () => {
    const hit = listQuotes({ q: "måne" });
    expect(hit.total).toBe(1);
    expect(hit.items[0].context).toContain("Månen");
    expect(listQuotes({ q: "MÅNE" }).total).toBe(1);
    expect(listQuotes({ q: "ØJNENE" }).total).toBe(1);
    expect(listQuotes({ q: "bedste" }).total).toBe(1); // tags er med i søgningen
    expect(listQuotes({ q: "stykker måne" }).total).toBe(1); // alle ord skal matche
    expect(listQuotes({ q: "stykker sol" }).total).toBe(0);
    expect(listQuotes({ q: "%" }).total).toBe(0); // jokertegn er bare tegn
  });

  it("filtrerer på år, alder, tag, favorit og billeder – også kombineret", async () => {
    const gammel = createQuote(mor.id, { text: "Mere is!", saidAt: "2025-07-10", tags: ["mad"], isFavorite: true });
    const medBillede = createQuote(far.id, { text: "", saidAt: "2026-05-01", tags: ["tegning"] }, { photosPending: true });
    await addPhoto(medBillede.id, fixture("tegning.png"));

    expect(listQuotes({ year: 2025 }).items.map((q) => q.id)).toEqual([gammel.id]);
    expect(listQuotes({ year: 2026 }).total).toBe(3);
    // Født 2024-04-01: 1 år = 2025-04-01..2026-03-31, 2 år = 2026-04-01..
    expect(listQuotes({ age: 1 }).items.map((q) => q.id)).toEqual([gammel.id]);
    expect(listQuotes({ age: 2 }).total).toBe(3);
    expect(listQuotes({ tag: "mad" }).total).toBe(1);
    expect(listQuotes({ tag: "ma" }).total).toBe(0); // hele tagget skal matche
    expect(listQuotes({ favorite: true }).items.map((q) => q.id)).toEqual([gammel.id]);
    expect(listQuotes({ withPhotos: true }).items.map((q) => q.id)).toEqual([medBillede.id]);
    expect(listQuotes({ year: 2026, withPhotos: true, tag: "tegning" }).total).toBe(1);
    expect(listQuotes({ year: 2025, withPhotos: true }).total).toBe(0);
  });

  it("sorterer nyeste først og kan hentes i portioner", () => {
    const all = listQuotes({});
    expect(all.total).toBe(4);
    const dates = all.items.map((q) => q.saidAt);
    expect(dates).toEqual([...dates].sort().reverse());
    const page = listQuotes({}, { offset: 1, limit: 2 });
    expect(page.items.map((q) => q.id)).toEqual(all.items.slice(1, 3).map((q) => q.id));
    expect(page.total).toBe(4);
  });

  it("afspejler filtre i URL'en begge veje", () => {
    const f = { year: 2026, age: 2, tag: "bedste", withPhotos: true, favorite: true, q: "måne" };
    const href = timelineHref(f);
    expect(href).toBe("/?q=m%C3%A5ne&aar=2026&alder=2&tag=bedste&favorit=1&billeder=1");
    expect(parseFilters(new URLSearchParams(href.slice(2)))).toEqual(f);
    expect(parseFilters({ aar: "abc", alder: "", billeder: "0" })).toEqual({});
    expect(parseFilters({ alder: "0" })).toEqual({ age: 0 });
  });

  it("tilbyder de år og aldre, der findes citater for", () => {
    expect(filterOptions()).toEqual({ years: [2026, 2025], ages: [2, 1] });
  });

  it("tæller tags", () => {
    const tags = listTags();
    expect(tags.find((t) => t.tag === "bedste")?.count).toBe(1);
    expect(tags.map((t) => t.tag)).toContain("tegning");
  });

  it("kan redigeres – også af den anden forælder", () => {
    const q = createQuote(mor.id, { text: "Gammel tekst", saidAt: "2026-09-01" });
    const upd = updateQuote(q.id, { text: "Ny tekst", context: "ved morgenmaden", tags: ["Morgen"], saidAt: "2026-09-02" });
    expect(upd).toMatchObject({ text: "Ny tekst", context: "ved morgenmaden", tags: ["morgen"], saidAt: "2026-09-02" });
    expect(upd.createdBy.name).toBe("Mor");
    expect(listQuotes({ q: "morgenmaden" }).total).toBe(1);
    expect(listQuotes({ q: "gammel" }).total).toBe(0);
    expect(() => updateQuote(q.id, { text: "" })).toThrow(/billede/);
    expect(updateQuote(q.id, { isFavorite: true }).isFavorite).toBe(true);
  });

  it("slettes til papirkurv, kan gendannes og ryddes efter 30 dage", () => {
    const q = createQuote(mor.id, { text: "Skal i papirkurven", saidAt: "2026-08-01" });
    softDeleteQuote(q.id);
    expect(getQuote(q.id)).toBeNull();
    expect(listQuotes({ q: "papirkurven" }).total).toBe(0);
    expect(listTrash().map((t) => t.id)).toEqual([q.id]);
    expect(() => updateQuote(q.id, { text: "x" })).toThrow();

    restoreQuote(q.id);
    expect(getQuote(q.id)?.text).toBe("Skal i papirkurven");
    expect(listTrash()).toEqual([]);

    softDeleteQuote(q.id);
    const deletedAt = Date.parse(getQuote(q.id, { includeDeleted: true })!.deletedAt!);
    expect(purgeExpired(new Date(deletedAt + 29 * 86_400_000))).toBe(0);
    expect(listTrash()).toHaveLength(1);
    expect(purgeExpired(new Date(deletedAt + 31 * 86_400_000))).toBe(1);
    expect(getQuote(q.id, { includeDeleted: true })).toBeNull();
  });

  it("viser 'på denne dag' for samme dato tidligere år", () => {
    const sidsteAar = createQuote(mor.id, { text: "For et år siden", saidAt: "2025-11-29" });
    createQuote(mor.id, { text: "I dag", saidAt: "2026-11-29" });
    createQuote(mor.id, { text: "Dagen før", saidAt: "2025-11-28" });
    expect(onThisDay("2026-11-29").map((q) => q.id)).toEqual([sidsteAar.id]);
    expect(onThisDay("2026-06-01")).toEqual([]);
  });

  it("trækker et tilfældigt guldkorn – helst et andet end det, man lige så", () => {
    const first = randomQuote()!;
    expect(first).toBeTruthy();
    for (let i = 0; i < 20; i++) expect(randomQuote(first.id)!.id).not.toBe(first.id);
  });
});

describe("billeder på citater", () => {
  it("højst 5 billeder, rækkefølgen kan ændres, og de kan slettes enkeltvis", async () => {
    const q = createQuote(mor.id, { text: "", saidAt: "2026-06-01" }, { photosPending: true });
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push((await addPhoto(q.id, fixture("skilt.webp"))).id);
    await expect(addPhoto(q.id, fixture("skilt.webp"))).rejects.toThrow(/højst være 5/);
    expect(getQuote(q.id)!.photos.map((p) => p.id)).toEqual(ids);

    const reversed = [...ids].reverse();
    reorderPhotos(q.id, reversed);
    expect(getQuote(q.id)!.photos.map((p) => p.id)).toEqual(reversed);
    expect(() => reorderPhotos(q.id, ids.slice(1))).toThrow();

    for (const id of ids.slice(1)) deletePhoto(id);
    expect(getQuote(q.id)!.photos.map((p) => p.id)).toEqual([ids[0]]);
    // Sidste billede på et citat uden tekst kan ikke slettes.
    expect(() => deletePhoto(ids[0])).toThrow(/mindst ét billede/);
    updateQuote(q.id, { text: "Nu med tekst" });
    deletePhoto(ids[0]);
    expect(getQuote(q.id)!.photos).toEqual([]);
  });

  it("skjuler og rydder tomme rester efter et fejlet upload", () => {
    const orphan = createQuote(mor.id, { text: "", saidAt: "2026-06-02" }, { photosPending: true });
    expect(listQuotes({}).items.some((q) => q.id === orphan.id)).toBe(false);
    expect(purgeExpired(new Date(Date.now() + 2 * 86_400_000))).toBeGreaterThanOrEqual(1);
    expect(getDb().select().from(schema.quotes).where(eq(schema.quotes.id, orphan.id)).get()).toBeUndefined();
  });
});
