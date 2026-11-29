import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createToken, passwordFingerprint, verifyToken } from "@/lib/auth/token";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { loginBlockedFor, recordLoginFailure, recordLoginSuccess, resetRateLimits } from "@/lib/auth/ratelimit";
import { seedFromEnv } from "@/lib/seed";
import { runWeeklyReminders } from "@/lib/notify";
import { createQuote } from "@/lib/quotes";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { SESSION_DAYS } from "@/lib/config";
import { cleanup, freshInstall } from "./helpers";

let dir: string;
beforeAll(() => {
  delete process.env.SESSION_SECRET;
  dir = freshInstall("auth");
});
afterAll(() => cleanup(dir));

describe("session-token", () => {
  it("gælder i mindst 30 dage og kan ikke forfalskes", () => {
    const now = Date.now();
    const token = createToken("user-1", "abc", now);
    expect(verifyToken(token, now)).toMatchObject({ userId: "user-1", pw: "abc" });
    expect(SESSION_DAYS).toBeGreaterThanOrEqual(30);
    expect(verifyToken(token, now + 31 * 86_400_000)).not.toBeNull();
    expect(verifyToken(token, now + (SESSION_DAYS + 1) * 86_400_000)).toBeNull();

    const parts = token.split(".");
    expect(verifyToken([parts[0], "user-2", ...parts.slice(2)].join("."), now)).toBeNull(); // andet bruger-id
    parts[4] = String(Number(parts[4]) + 1_000_000_000);
    expect(verifyToken(parts.join("."), now)).toBeNull(); // forlænget udløb
    expect(verifyToken("", now)).toBeNull();
    expect(verifyToken("v1.a.b.c", now)).toBeNull();
  });

  it("gemmer en selvlavet hemmelighed i datamappen, så sessioner overlever genstart", () => {
    createToken("u", "p");
    const file = path.join(dir, ".session-secret");
    expect(fs.existsSync(file)).toBe(true);
    expect(fs.readFileSync(file, "utf8").length).toBeGreaterThanOrEqual(64);
  });
});

describe("adgangskoder", () => {
  it("hashes med bcrypt og kan verificeres", async () => {
    const hash = await hashPassword("hemmelig-kode-1");
    expect(hash).toMatch(/^\$2[aby]\$12\$/);
    expect(await verifyPassword("hemmelig-kode-1", hash)).toBe(true);
    expect(await verifyPassword("forkert", hash)).toBe(false);
    expect(await verifyPassword("hvad som helst", "!")).toBe(false); // bruger uden login
    expect(passwordFingerprint(hash)).not.toBe(passwordFingerprint(await hashPassword("hemmelig-kode-1")));
  });
});

describe("rate limiting på login", () => {
  beforeEach(() => resetRateLimits());

  it("spærrer efter 5 forkerte forsøg og åbner igen efter 15 minutter", () => {
    const now = 1_000_000;
    for (let i = 0; i < 5; i++) {
      expect(loginBlockedFor("1.2.3.4", "mor@example.com", now)).toBe(0);
      recordLoginFailure("1.2.3.4", "mor@example.com", now);
    }
    expect(loginBlockedFor("1.2.3.4", "mor@example.com", now)).toBeGreaterThan(0);
    expect(loginBlockedFor("1.2.3.4", "MOR@example.com", now)).toBeGreaterThan(0);
    expect(loginBlockedFor("5.6.7.8", "mor@example.com", now)).toBe(0); // en anden adresse er ikke spærret
    expect(loginBlockedFor("1.2.3.4", "mor@example.com", now + 16 * 60_000)).toBe(0);
  });

  it("nulstiller tælleren ved korrekt login", () => {
    for (let i = 0; i < 4; i++) recordLoginFailure("1.2.3.4", "far@example.com");
    recordLoginSuccess("1.2.3.4", "far@example.com");
    recordLoginFailure("1.2.3.4", "far@example.com");
    expect(loginBlockedFor("1.2.3.4", "far@example.com")).toBe(0);
  });
});

describe("seed og påmindelser", () => {
  const env = {
    USER1_EMAIL: "Mor@Example.com",
    USER1_PASSWORD: "hemmelig-mor-1",
    USER1_NAME: "Mor",
    USER2_EMAIL: "far@example.com",
    USER2_PASSWORD: "hemmelig-far-1",
    USER2_NAME: "Far",
    CHILD_NAME: "Aksel",
    CHILD_BIRTH_DATE: "2024-04-01",
  } as unknown as NodeJS.ProcessEnv;
  const quiet = () => {};

  it("opretter to brugere og ét barn og kan køres igen uden at ændre noget", async () => {
    await seedFromEnv(env, quiet);
    const db = getDb();
    const before = db.select().from(schema.users).all();
    expect(before.map((u) => u.email).sort()).toEqual(["far@example.com", "mor@example.com"]);
    expect(db.select().from(schema.children).all()).toMatchObject([{ name: "Aksel", birthDate: "2024-04-01" }]);

    await seedFromEnv(env, quiet);
    const after = db.select().from(schema.users).all();
    expect(after).toEqual(before); // samme hash → ingen bliver logget ud ved genstart
    expect(db.select().from(schema.children).all()).toHaveLength(1);
  });

  it("opdaterer adgangskode og fødselsdato, når miljøvariablerne ændres", async () => {
    await seedFromEnv({ ...env, USER1_PASSWORD: "en-helt-ny-kode", CHILD_BIRTH_DATE: "2024-04-02" }, quiet);
    const db = getDb();
    const mor = db.select().from(schema.users).all().find((u) => u.email === "mor@example.com")!;
    expect(await verifyPassword("en-helt-ny-kode", mor.passwordHash)).toBe(true);
    expect(db.select().from(schema.children).get()?.birthDate).toBe("2024-04-02");
  });

  it("springer brugere med for kort adgangskode over", async () => {
    const log: string[] = [];
    await seedFromEnv({ USER3_EMAIL: "x@example.com", USER3_PASSWORD: "kort" } as unknown as NodeJS.ProcessEnv, (m) => log.push(m));
    expect(log.join("\n")).toMatch(/mindst 8 tegn/);
    expect(getDb().select().from(schema.users).all()).toHaveLength(2);
  });

  it("sender kun påmindelse til dem, der har slået den til og ikke har gemt noget i 7 dage", async () => {
    const db = getDb();
    const [far, mor] = db.select().from(schema.users).all().sort((a, b) => a.email.localeCompare(b.email));
    const sent: string[] = [];
    const send = async (m: { to: string }) => void sent.push(m.to);
    const later = (days: number) => new Date(Date.now() + days * 86_400_000);

    // Slået fra som standard.
    expect(await runWeeklyReminders(later(30), send)).toBe(0);

    db.update(schema.users).set({ notifyWeekly: true }).where(eq(schema.users.id, far.id)).run();
    createQuote(mor.id, { text: "Nyt guldkorn", saidAt: "2026-11-01" });
    // Før der er gået 7 dage, sendes intet.
    expect(await runWeeklyReminders(later(3), send)).toBe(0);
    // Dag 8: kun Far har slået påmindelsen til.
    expect(await runWeeklyReminders(later(8), send)).toBe(1);
    expect(sent).toEqual([far.email]);
    // Højst én mail om ugen.
    expect(await runWeeklyReminders(later(9), send)).toBe(0);
    expect(await runWeeklyReminders(later(16), send)).toBe(1);

    // Mor slår den til. Hun gemte et guldkorn "i dag", så hun hører først noget efter 7 dage uden nye.
    db.update(schema.users).set({ notifyWeekly: true, lastNotifiedAt: null }).run();
    sent.length = 0;
    expect(await runWeeklyReminders(later(6), send)).toBe(0);
    expect(await runWeeklyReminders(later(8), send)).toBe(2);
    expect(sent.sort()).toEqual([far.email, mor.email]);
  });
});
