import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Al adgang uden login skal afvises. Alle API-ruter skal derfor gå gennem api()-indpakningen,
 * som kræver en gyldig session. Den eneste undtagelse er selve login-ruten.
 */
function routeFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? routeFiles(full) : e.name === "route.ts" ? [full] : [];
  });
}

describe("API-ruter", () => {
  const apiDir = path.join(process.cwd(), "src", "app", "api");
  const files = routeFiles(apiDir);

  it("findes", () => {
    expect(files.length).toBeGreaterThan(8);
  });

  for (const file of files) {
    const rel = path.relative(apiDir, file);
    if (rel === path.join("login", "route.ts")) continue;
    it(`${rel} kræver login for alle metoder`, () => {
      const src = fs.readFileSync(file, "utf8");
      const handlers = [...src.matchAll(/export\s+(?:async\s+function|const)\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b([^\n]*)/g)];
      expect(handlers.length).toBeGreaterThan(0);
      for (const h of handlers) {
        expect(h[2], `${h[1]} i ${rel} skal være pakket ind i api(...)`).toMatch(/^\s*=\s*api(<[^>]*>)?\(/);
      }
    });
  }

  it("alle sider under (app) kræver login via layoutet", () => {
    const layout = fs.readFileSync(path.join(process.cwd(), "src", "app", "(app)", "layout.tsx"), "utf8");
    expect(layout).toMatch(/await requireUser\(\)/);
  });
});
