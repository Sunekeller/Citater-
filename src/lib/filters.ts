/** Filtre på tidslinjen. Afspejles i URL'en, så en visning kan deles. */
export type Filters = {
  year?: number;
  /** Alder i hele år, fx 2 = "2 år". */
  age?: number;
  tag?: string;
  withPhotos?: boolean;
  favorite?: boolean;
  q?: string;
};

type ParamSource = URLSearchParams | Record<string, string | string[] | undefined>;

function read(src: ParamSource, key: string): string | undefined {
  if (src instanceof URLSearchParams) return src.get(key) ?? undefined;
  const v = src[key];
  return Array.isArray(v) ? v[0] : v;
}

export function parseFilters(src: ParamSource): Filters {
  const f: Filters = {};
  const year = Number(read(src, "aar"));
  if (Number.isInteger(year) && year >= 1900 && year <= 2200) f.year = year;
  const ageRaw = read(src, "alder");
  const age = Number(ageRaw);
  if (ageRaw !== undefined && ageRaw !== "" && Number.isInteger(age) && age >= 0 && age <= 120) f.age = age;
  const tag = read(src, "tag")?.trim();
  if (tag) f.tag = tag.slice(0, 60);
  if (read(src, "billeder") === "1") f.withPhotos = true;
  if (read(src, "favorit") === "1") f.favorite = true;
  const q = read(src, "q")?.trim();
  if (q) f.q = q.slice(0, 100);
  return f;
}

export function filtersToParams(f: Filters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.year !== undefined) p.set("aar", String(f.year));
  if (f.age !== undefined) p.set("alder", String(f.age));
  if (f.tag) p.set("tag", f.tag);
  if (f.favorite) p.set("favorit", "1");
  if (f.withPhotos) p.set("billeder", "1");
  return p;
}

export function hasFilters(f: Filters): boolean {
  return filtersToParams(f).size > 0;
}

export function timelineHref(f: Filters): string {
  const s = filtersToParams(f).toString();
  return s ? `/?${s}` : "/";
}
