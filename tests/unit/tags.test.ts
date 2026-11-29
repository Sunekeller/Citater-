import { describe, expect, it } from "vitest";
import { normalizeTag, normalizeTags } from "@/lib/tags";
import { buildSearchText, likePattern, normalizeSearch, searchTerms } from "@/lib/search";

describe("tag-normalisering", () => {
  it("gør 'Bedste' og 'bedste ' til samme tag", () => {
    expect(normalizeTag("Bedste")).toBe("bedste");
    expect(normalizeTag("bedste ")).toBe("bedste");
    expect(normalizeTags(["Bedste", "bedste ", "  BEDSTE"])).toEqual(["bedste"]);
  });

  it("håndterer danske tegn", () => {
    expect(normalizeTag("  ÆBLER og Øl på ÅEN ")).toBe("æbler og øl på åen");
  });

  it("fjerner # og komma og samler mellemrum", () => {
    expect(normalizeTag("#Sjov")).toBe("sjov");
    expect(normalizeTag("i   bilen")).toBe("i bilen");
    expect(normalizeTags("bil, Bedste,  ,BIL")).toEqual(["bil", "bedste"]);
  });

  it("bevarer rækkefølgen og dropper tomme og ikke-tekst", () => {
    expect(normalizeTags(["mad", "", "  ", 7, null, "Sang", "mad"])).toEqual(["mad", "sang"]);
    expect(normalizeTags(undefined)).toEqual([]);
  });

  it("samler forskellige Unicode-former af samme bogstav", () => {
    expect(normalizeTag("å")).toBe("å"); // a + ring → å
  });
});

describe("søgning", () => {
  it("matcher uanset store/små bogstaver og danske tegn", () => {
    const haystack = buildSearchText("Den er gået i stykker", "Kiggede på Månen", ["Aften"]);
    expect(haystack).toContain(normalizeSearch("måne"));
    expect(haystack).toContain(normalizeSearch("MÅNEN"));
    expect(haystack).toContain("aften");
    expect(normalizeSearch("ÆØÅ")).toBe("æøå");
  });

  it("deler søgningen i ord og escaper jokertegn", () => {
    expect(searchTerms("  Månen   BIL ")).toEqual(["månen", "bil"]);
    expect(likePattern("100%_ok")).toBe("%100\\%\\_ok%");
  });
});
