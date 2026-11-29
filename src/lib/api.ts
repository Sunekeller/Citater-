import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, type SessionUser } from "./auth/session";
import { HttpError } from "./errors";

export { HttpError };

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

/** Afviser skrivende kald fra andre websteder (ekstra værn oven på SameSite-cookien). */
export function sameOrigin(req: NextRequest): boolean {
  if (req.method === "GET" || req.method === "HEAD") return true;
  const origin = req.headers.get("origin");
  if (!origin) return true; // ikke en browser på tværs af domæner
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function clientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "lokal";
}

type Ctx<P> = { params: Promise<P> };
type Handler<P> = (req: NextRequest, user: SessionUser, params: P) => Promise<Response> | Response;

/**
 * Indpakning til alle API-ruter: kræver login, tjekker oprindelse og oversætter fejl til JSON.
 * Alle ruter under /api (undtagen login) SKAL bruge denne – det håndhæves af en enhedstest.
 */
export function api<P = Record<string, never>>(handler: Handler<P>) {
  return async (req: NextRequest, ctx: Ctx<P>): Promise<Response> => {
    try {
      if (!sameOrigin(req)) return json({ error: "Ugyldig oprindelse." }, 403);
      const user = await getSessionUser();
      if (!user) return json({ error: "Du er ikke logget ind." }, 401);
      return await handler(req, user, await ctx.params);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error("[api]", req.method, req.nextUrl.pathname, err);
      return json({ error: "Noget gik galt. Prøv igen." }, 500);
    }
  };
}

export async function readJson(req: NextRequest): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    /* falder igennem */
  }
  throw new HttpError(400, "Ugyldige data.");
}
