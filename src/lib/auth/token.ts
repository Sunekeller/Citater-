import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { dataDir, SESSION_DAYS } from "../config";

/**
 * Signeret session-token (HMAC-SHA256). Ingen session-tabel: tokenet bærer bruger-id,
 * udstedelsestid og udløb, og kan kun laves af den, der kender SESSION_SECRET.
 */

const g = globalThis as unknown as { __guldkornSecret?: { key: string; secret: Buffer } };

function loadSecret(): Buffer {
  const env = process.env.SESSION_SECRET?.trim();
  const file = path.join(dataDir(), ".session-secret");
  const cacheKey = env ? `env:${env}` : `file:${file}`;
  if (g.__guldkornSecret?.key === cacheKey) return g.__guldkornSecret.secret;

  let secret: Buffer;
  if (env) {
    if (env.length < 32) throw new Error("SESSION_SECRET skal være mindst 32 tegn.");
    secret = Buffer.from(env, "utf8");
  } else {
    // Ingen hemmelighed angivet: lav én og gem den ved siden af databasen, så sessioner overlever genstart.
    try {
      secret = Buffer.from(fs.readFileSync(file, "utf8").trim(), "hex");
      if (secret.length < 32) throw new Error("for kort");
    } catch {
      fs.mkdirSync(dataDir(), { recursive: true });
      secret = crypto.randomBytes(48);
      try {
        fs.writeFileSync(file, secret.toString("hex"), { mode: 0o600, flag: "wx" });
      } catch {
        // En anden proces nåede først – brug dens.
        secret = Buffer.from(fs.readFileSync(file, "utf8").trim(), "hex");
      }
    }
  }
  g.__guldkornSecret = { key: cacheKey, secret };
  return secret;
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", loadSecret()).update(payload).digest("base64url");
}

export type SessionClaims = {
  userId: string;
  /** Kort fingeraftryk af password-hash: skifter man adgangskode, bliver gamle sessioner ugyldige. */
  pw: string;
  issuedAt: number;
  expiresAt: number;
};

export function passwordFingerprint(passwordHash: string): string {
  return crypto.createHash("sha256").update(passwordHash).digest("base64url").slice(0, 12);
}

export function createToken(userId: string, pw: string, now: number = Date.now()): string {
  const exp = now + SESSION_DAYS * 86_400_000;
  const payload = `v1.${userId}.${pw}.${now}.${exp}`;
  return `${payload}.${sign(payload)}`;
}

export function verifyToken(token: string | undefined | null, now: number = Date.now()): SessionClaims | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 6 || parts[0] !== "v1") return null;
  const [, userId, pw, iat, exp, sig] = parts;
  const expected = sign(`v1.${userId}.${pw}.${iat}.${exp}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const issuedAt = Number(iat);
  const expiresAt = Number(exp);
  if (!Number.isFinite(issuedAt) || !Number.isFinite(expiresAt) || expiresAt <= now) return null;
  return { userId, pw, issuedAt, expiresAt };
}

export function cookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  };
}
