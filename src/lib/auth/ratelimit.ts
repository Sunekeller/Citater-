/** Simpel rate limiting i hukommelsen. Rækker fint til én container og to brugere. */

type Entry = { count: number; resetAt: number };

const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_KEY = 5; // pr. IP + e-mail
const MAX_PER_IP = 20;

const g = globalThis as unknown as { __guldkornRate?: Map<string, Entry> };
const store = (g.__guldkornRate ??= new Map<string, Entry>());

function get(key: string, now: number): Entry {
  let e = store.get(key);
  if (!e || e.resetAt <= now) {
    e = { count: 0, resetAt: now + WINDOW_MS };
    store.set(key, e);
  }
  return e;
}

function keys(ip: string, email: string): [string, string] {
  return [`k:${ip}|${email.toLowerCase()}`, `ip:${ip}`];
}

/** Returnerer antal sekunder til næste forsøg, eller 0 hvis der må forsøges. */
export function loginBlockedFor(ip: string, email: string, now: number = Date.now()): number {
  const [k, i] = keys(ip, email);
  const a = get(k, now);
  const b = get(i, now);
  if (a.count >= MAX_PER_KEY) return Math.ceil((a.resetAt - now) / 1000);
  if (b.count >= MAX_PER_IP) return Math.ceil((b.resetAt - now) / 1000);
  return 0;
}

export function recordLoginFailure(ip: string, email: string, now: number = Date.now()): void {
  const [k, i] = keys(ip, email);
  get(k, now).count += 1;
  get(i, now).count += 1;
  if (store.size > 5000) {
    for (const [key, e] of store) if (e.resetAt <= now) store.delete(key);
  }
}

export function recordLoginSuccess(ip: string, email: string): void {
  store.delete(keys(ip, email)[0]);
}

export function resetRateLimits(): void {
  store.clear();
}
