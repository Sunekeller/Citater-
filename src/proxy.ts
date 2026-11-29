import { NextResponse, type NextRequest } from "next/server";
import { cookieSecure, SESSION_COOKIE } from "@/lib/config";
import { cookieOptions, createToken, verifyToken } from "@/lib/auth/token";

/**
 * Første værn: intet under appen kan hentes uden en gyldig session-cookie.
 * (Sider og API-ruter tjekker derudover selv brugeren mod databasen.)
 */
const PUBLIC = new Set(["/login", "/api/login"]);

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.has(pathname)) return NextResponse.next();

  const claims = verifyToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (!claims) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Du er ikke logget ind." }, { status: 401 });
    }
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  const res = NextResponse.next();
  // Rullende session: forny cookien højst én gang i døgnet, så man aldrig bliver logget ud ved jævnlig brug.
  if (Date.now() - claims.issuedAt > 86_400_000) {
    res.cookies.set(SESSION_COOKIE, createToken(claims.userId, claims.pw), cookieOptions(cookieSecure()));
  }
  return res;
}

export const config = {
  matcher: [
    /*
     * Alt undtagen statiske filer til app-skallen (ingen personlige data) og de to ruter,
     * der modtager store filer – de må ikke bufferes af proxyen og tjekker selv login.
     */
    "/((?!_next/static|_next/image|icons/|manifest.webmanifest|sw.js|offline.html|favicon.ico|api/import$|api/quotes/[^/]+/photos$).*)",
  ],
};
