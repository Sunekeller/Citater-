import { describe, expect, it } from "vitest";
import { ageAt, ageLabel, formatAge } from "@/lib/age";

describe("aldersberegning", () => {
  it("regner hele år og måneder", () => {
    expect(ageAt("2024-04-01", "2026-11-04")).toMatchObject({ years: 2, months: 7 });
    expect(ageLabel("2024-04-01", "2026-11-04")).toBe("2 år 7 mdr.");
  });

  it("tæller først måneden, når månedsdagen er nået", () => {
    expect(ageLabel("2024-04-15", "2026-11-14")).toBe("2 år 6 mdr.");
    expect(ageLabel("2024-04-15", "2026-11-15")).toBe("2 år 7 mdr.");
  });

  it("viser kun år på fødselsdagen", () => {
    expect(ageLabel("2024-04-15", "2026-04-15")).toBe("2 år");
    expect(ageLabel("2024-04-15", "2026-04-14")).toBe("1 år 11 mdr.");
  });

  it("bruger ental for én måned", () => {
    expect(ageLabel("2024-04-15", "2024-05-15")).toBe("1 md.");
    expect(ageLabel("2024-04-15", "2025-05-20")).toBe("1 år 1 md.");
  });

  it("viser måneder alene under 1 år", () => {
    expect(ageLabel("2024-04-15", "2024-11-20")).toBe("7 mdr.");
  });

  it("viser dage i den første måned", () => {
    expect(ageLabel("2024-04-15", "2024-04-15")).toBe("nyfødt");
    expect(ageLabel("2024-04-15", "2024-04-16")).toBe("1 dag");
    expect(ageLabel("2024-04-15", "2024-05-01")).toBe("16 dage");
  });

  it("håndterer fødsel sidst på måneden", () => {
    // Født 31. januar: 28. februar (ikke skudår) tæller som én måned.
    expect(ageLabel("2023-01-31", "2023-02-27")).toBe("27 dage");
    expect(ageLabel("2023-01-31", "2023-02-28")).toBe("1 md.");
    expect(ageLabel("2023-01-31", "2023-03-30")).toBe("1 md.");
    expect(ageLabel("2023-01-31", "2023-03-31")).toBe("2 mdr.");
  });

  it("håndterer skudårsbørn", () => {
    expect(ageLabel("2024-02-29", "2025-02-27")).toBe("11 mdr.");
    expect(ageLabel("2024-02-29", "2025-02-28")).toBe("1 år");
    expect(ageLabel("2024-02-29", "2028-02-29")).toBe("4 år");
  });

  it("håndterer årsskifte", () => {
    expect(ageLabel("2023-12-20", "2024-01-19")).toBe("30 dage");
    expect(ageLabel("2023-12-20", "2024-01-20")).toBe("1 md.");
    expect(ageLabel("2023-12-20", "2026-01-05")).toBe("2 år");
  });

  it("giver intet for datoer før fødslen", () => {
    expect(ageAt("2024-04-15", "2024-04-14")).toBeNull();
    expect(formatAge(null)).toBe("");
  });
});
