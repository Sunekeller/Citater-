import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb, getDb, schema } from "@/lib/db";

export const FIXTURES = path.join(process.cwd(), "tests", "fixtures");

export function fixture(name: string): Buffer {
  return fs.readFileSync(path.join(FIXTURES, name));
}

/** Skifter til en frisk, tom installation i en midlertidig mappe. */
export function freshInstall(label = "guldkorn"): string {
  closeDb();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `${label}-`));
  process.env.DATA_DIR = dir;
  getDb();
  return dir;
}

export function useInstall(dir: string): void {
  closeDb();
  process.env.DATA_DIR = dir;
  getDb();
}

export function cleanup(...dirs: string[]): void {
  closeDb();
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
}

export function seedBasics(opts: { birthDate?: string } = {}) {
  const db = getDb();
  const now = new Date().toISOString();
  const mor = { id: crypto.randomUUID(), email: "mor@example.com", passwordHash: "!", displayName: "Mor", createdAt: now };
  const far = { id: crypto.randomUUID(), email: "far@example.com", passwordHash: "!", displayName: "Far", createdAt: now };
  db.insert(schema.users).values([mor, far]).run();
  const child = { id: crypto.randomUUID(), name: "Aksel", birthDate: opts.birthDate ?? "2024-04-01" };
  db.insert(schema.children).values(child).run();
  return { mor, far, child };
}
