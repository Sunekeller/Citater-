import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const FIXTURES = path.join(process.cwd(), "tests", "fixtures");
const fx = (name: string) => path.join(FIXTURES, name);

test.describe.configure({ mode: "serial" });

async function login(page: Page, who: "mor" | "far" = "mor") {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(`${who}@example.com`);
  await page.getByLabel("Adgangskode").fill(`e2e-hemmelig-${who}`);
  await page.getByRole("button", { name: "Log ind" }).click();
  await expect(page.getByRole("link", { name: "Tilføj guldkorn" })).toBeVisible();
}

const card = (page: Page, text: string) => page.getByTestId("quote-card").filter({ hasText: text });

test("uden login afvises alt – sider, API og billeder", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  for (const p of ["/ny", "/mere", "/papirkurv", "/tilfaeldig", "/citat/abc"]) {
    const res = await request.get(p, { maxRedirects: 0 });
    expect(res.status(), p).toBe(307);
    expect(res.headers().location).toContain("/login");
  }
  for (const p of ["/api/quotes", "/api/tags", "/api/random", "/api/export/zip", "/api/export/pdf", "/api/photos/abc"]) {
    expect((await request.get(p)).status(), p).toBe(401);
  }
  expect((await request.post("/api/quotes", { data: { text: "x", saidAt: "2026-01-01" } })).status()).toBe(401);
  expect((await request.post("/api/import", { data: "x" })).status()).toBe(401);
  expect((await request.post("/api/quotes/abc/photos", { data: "x" })).status()).toBe(401);
});

test("forkert adgangskode afvises", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill("mor@example.com");
  await page.getByLabel("Adgangskode").fill("forkert-kode");
  await page.getByRole("button", { name: "Log ind" }).click();
  await expect(page.locator("p.error")).toHaveText("Forkert e-mail eller adgangskode.");
  await expect(page).toHaveURL(/\/login$/);
});

test("login → tilføj citat med billeder → se det på tidslinjen", async ({ page, browser, playwright, baseURL }) => {
  await login(page);

  // Tilføj: citat, dato, kontekst, to tags og tre billeder (JPEG, HEIC fra iPhone, PNG).
  await page.getByRole("link", { name: "Tilføj guldkorn" }).click();
  await expect(page).toHaveURL(/\/ny$/);
  await page.getByLabel("Citat").fill("Månen er gået i stykker");
  await page.getByTestId("photo-input").setInputFiles([fx("foto-exif.jpg"), fx("iphone.heic"), fx("tegning.png")]);
  // EXIF-datoen fra billedet foreslås, fordi datoen ikke er rørt.
  await expect(page.getByLabel("Dato")).toHaveValue("2025-06-14");
  await expect(page.getByText("Datoen er foreslået ud fra billedet.")).toBeVisible();
  await page.getByLabel("Dato").fill("2026-11-04");
  await expect(page.getByText("2 år 7 mdr.")).toBeVisible();
  await page.getByLabel("Kontekst (valgfri)").fill("i bilen på vej til bedste");
  await page.getByLabel("Tags (valgfri)").fill("Bedste,");
  await page.getByLabel("Tags (valgfri)").fill(" BIL ");
  await page.getByRole("button", { name: "Gem" }).click();

  // Tilbage på tidslinjen med bekræftelse og det nye citat øverst.
  await expect(page.getByText("Guldkorn gemt")).toBeVisible();
  const first = page.getByTestId("quote-card").first();
  await expect(first).toContainText("Månen er gået i stykker");
  await expect(first).toContainText("4. november 2026 · 2 år 7 mdr.");
  await expect(first).toContainText("i bilen på vej til bedste");
  await expect(first.locator(".tag")).toHaveText(["bedste", "bil"]);
  await expect(first.locator(".by")).toHaveText("Mor");
  await expect(page.getByRole("heading", { name: /November 2026/ })).toBeVisible();

  // Alle tre billeder vises som thumbnails og er faktisk indlæst.
  const thumbs = first.locator(".thumb img");
  await expect(thumbs).toHaveCount(3);
  await expect.poll(() => thumbs.evaluateAll((imgs) => (imgs as HTMLImageElement[]).every((i) => i.complete && i.naturalWidth > 0))).toBe(true);
  expect(await thumbs.evaluateAll((imgs) => (imgs as HTMLImageElement[]).map((i) => Math.max(i.naturalWidth, i.naturalHeight)))).toEqual([400, 400, 400]);

  // Billederne: JPEG, maks. 2000 px – og kan ikke hentes uden login.
  const data = await (await page.request.get("/api/quotes")).json();
  const quote = data.items[0];
  expect(quote.photos.map((p: { width: number; height: number }) => [p.width, p.height])).toEqual([
    [1333, 2000], // JPEG 3000x2000, roteret efter EXIF
    [1500, 2000], // HEIC 2400x3200
    [1200, 1600], // PNG, ikke forstørret
  ]);
  for (const size of ["", "?s=thumb"]) {
    const url = `/api/photos/${quote.photos[1].id}${size}`;
    const ok = await page.request.get(url);
    expect(ok.status()).toBe(200);
    expect(ok.headers()["content-type"]).toBe("image/jpeg");
    expect(ok.headers()["cache-control"]).toContain("private");
    const body = await ok.body();
    expect(body.subarray(0, 3).toString("hex")).toBe("ffd8ff"); // JPEG
    expect(body.includes(Buffer.from("Exif"))).toBe(false);
    const anonymous = await playwright.request.newContext({ baseURL });
    expect((await anonymous.get(url)).status()).toBe(401);
    await anonymous.dispose();
  }

  // Sessionen huskes: en ny browser med de gemte cookies er stadig logget ind, og cookien lever i mindst 30 dage.
  const state = await page.context().storageState();
  const session = state.cookies.find((c) => c.name === "guldkorn_session")!;
  expect(session.httpOnly).toBe(true);
  expect(session.sameSite).toBe("Lax");
  expect(session.expires - Date.now() / 1000).toBeGreaterThan(30 * 86_400);
  const later = await browser.newContext({ storageState: state });
  const page2 = await later.newPage();
  await page2.goto("/");
  await expect(card(page2, "Månen er gået i stykker")).toBeVisible();
  await later.close();
});

test("citat kan gemmes med kun tekst, og billede kan gemmes uden tekst", async ({ page }) => {
  await login(page);
  await page.goto("/ny");
  await page.getByLabel("Citat").fill("Jeg er ikke træt, mine øjne hviler sig bare");
  await page.getByRole("button", { name: "Gem" }).click();
  await expect(page.getByTestId("quote-card").first()).toContainText("mine øjne hviler sig bare");

  await page.goto("/ny");
  await page.getByRole("button", { name: "Gem" }).click();
  await expect(page.locator("p.error")).toHaveText("Skriv et citat eller vedhæft mindst ét billede.");
  await page.getByTestId("photo-input").setInputFiles(fx("skilt.webp"));
  await page.getByLabel("Dato").fill("2026-11-10");
  await page.getByRole("button", { name: "Gem" }).click();
  await expect(page.getByText("Guldkorn gemt")).toBeVisible();
  // Citatet er dateret tilbage i tiden, så det fremhæves øverst som "Lige gemt" – og står også på sin plads i tidslinjen.
  const justSaved = page.getByRole("region", { name: "Lige gemt" }).getByTestId("quote-card");
  await expect(justSaved).toContainText("10. november 2026");
  await expect(justSaved.locator(".thumb img")).toHaveCount(1);
  await expect(justSaved.locator(".quote")).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Lige gemt" })).toHaveCount(0);
  await expect(page.getByTestId("quote-card").filter({ hasText: "10. november 2026" })).toHaveCount(1);
});

test("søgning og filtre virker og afspejles i URL'en", async ({ page }) => {
  await login(page);
  // Søgning på "måne" finder citatet med "Månen" (store/små bogstaver og å).
  await page.getByRole("searchbox").fill("måne");
  await expect(page).toHaveURL(/q=m%C3%A5ne/);
  await expect(page.getByTestId("quote-card")).toHaveCount(1);
  await expect(page.getByText("1 guldkorn")).toBeVisible();
  // Søgning i kontekst og tags.
  await page.getByRole("searchbox").fill("BEDSTE");
  await expect(page.getByTestId("quote-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Nulstil" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("quote-card")).toHaveCount(3);

  // Favorit: markér månen-citatet med hjertet.
  await card(page, "Månen").getByRole("button", { name: "Markér som favorit" }).click();
  await expect(card(page, "Månen").getByRole("button", { name: "Fjern som favorit" })).toBeVisible();

  await page.getByLabel("Filtrér på år").selectOption("2026");
  await expect(page).toHaveURL(/aar=2026/);
  await page.getByLabel("Filtrér på alder").selectOption("2");
  await expect(page).toHaveURL(/alder=2/);
  await page.getByLabel("Filtrér på tag").selectOption("bil");
  await expect(page).toHaveURL(/tag=bil/);
  await page.getByRole("button", { name: "Favoritter" }).click();
  await expect(page).toHaveURL(/favorit=1/);
  await page.getByRole("button", { name: "Kun med billeder" }).click();
  await expect(page).toHaveURL(/billeder=1/);
  await expect(page.getByTestId("quote-card")).toHaveCount(1);
  await expect(page.getByTestId("quote-card")).toContainText("Månen er gået i stykker");

  // Samme URL i en ny fane giver samme visning (kan deles mellem forældrene).
  const url = page.url();
  expect(new URL(url).search).toBe("?aar=2026&alder=2&tag=bil&favorit=1&billeder=1");
  const other = await page.context().newPage();
  await other.goto(url);
  await expect(other.getByTestId("quote-card")).toHaveCount(1);
  await expect(other.getByLabel("Filtrér på tag")).toHaveValue("bil");
  await expect(other.getByRole("button", { name: "Favoritter" })).toHaveAttribute("aria-pressed", "true");
  await other.close();

  // Hvert filter for sig.
  await page.goto("/?billeder=1");
  await expect(page.getByTestId("quote-card")).toHaveCount(2);
  await page.goto("/?favorit=1");
  await expect(page.getByTestId("quote-card")).toHaveCount(1);
  await page.goto("/?alder=1");
  await expect(page.getByText("Ingen guldkorn her")).toBeVisible();
  await page.goto("/?aar=2026&tag=bedste");
  await expect(page.getByTestId("quote-card")).toHaveCount(1);
});

test("den anden forælder ser alt og kan redigere, slette til papirkurv og gendanne", async ({ page }) => {
  await login(page, "far");
  await card(page, "Månen").locator(".card-link").click();
  await expect(page).toHaveURL(/\/citat\//);
  await expect(page.getByText("Oprettet af Mor")).toBeVisible();

  // Lightbox med alle tre billeder.
  await page.getByRole("button", { name: "Vis billede 2 i fuld størrelse" }).click();
  await expect(page.getByTestId("lightbox")).toBeVisible();
  await expect(page.getByText("2 / 3")).toBeVisible();
  await page.getByRole("button", { name: "Luk" }).click();

  // Redigér: tekst, tag, fjern ét billede og byt om på de to andre.
  await page.getByRole("button", { name: "Redigér" }).click();
  await page.getByLabel("Citat").fill("Månen er gået i stykker. Kan vi lime den?");
  await page.getByLabel("Tags (valgfri)").fill("aften");
  await page.getByRole("button", { name: "Fjern billede 1" }).click();
  await page.getByRole("button", { name: "Flyt billede 2 frem" }).click();
  await page.getByRole("button", { name: "Gem" }).click();
  await expect(page.locator(".detail .quote")).toHaveText("Månen er gået i stykker. Kan vi lime den?");
  await expect(page.locator(".detail .tag")).toHaveText(["bedste", "bil", "aften"]);
  await expect(page.locator(".detail-photos img")).toHaveCount(2);
  const id = page.url().split("/").pop()!;
  const edited = (await (await page.request.get(`/api/quotes/${id}`)).json()).quote;
  expect(edited.photos.map((p: { width: number }) => p.width)).toEqual([1200, 1500]); // PNG først, så HEIC
  expect(edited.createdBy.name).toBe("Mor");

  // Slet → papirkurv → gendan.
  await page.getByRole("button", { name: "Slet" }).click();
  await expect(page.getByRole("heading", { name: "Slet dette guldkorn?" })).toBeVisible();
  await page.locator("dialog").getByRole("button", { name: "Slet" }).click();
  await expect(page.getByText("Flyttet til papirkurven")).toBeVisible();
  await expect(card(page, "Månen")).toHaveCount(0);

  await page.goto("/papirkurv");
  await expect(page.getByTestId("trash-item")).toContainText("Kan vi lime den?");
  await expect(page.getByTestId("trash-item")).toContainText("slettes permanent om 30 dage");
  await page.getByRole("button", { name: "Gendan" }).click();
  await expect(page.getByText("Papirkurven er tom")).toBeVisible();
  await page.goto("/");
  await expect(card(page, "Kan vi lime den?")).toBeVisible();
});

test("tilfældigt guldkorn og 'på denne dag'", async ({ page }) => {
  await login(page);
  // Et citat fra samme dato sidste år.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Copenhagen" }).format(new Date());
  const lastYear = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  const res = await page.request.post("/api/quotes", { data: { text: "Sagt på denne dag sidste år", saidAt: lastYear } });
  expect(res.status()).toBe(201);

  await page.goto("/");
  const memories = page.getByRole("region", { name: "På denne dag" });
  await expect(memories).toContainText("For 1 år siden");
  await expect(memories).toContainText("Sagt på denne dag sidste år");

  await page.getByRole("link", { name: "Tilfældigt guldkorn" }).click();
  await expect(page).toHaveURL(/\/tilfaeldig$/);
  const body = page.locator(".random-body");
  await expect(body).toBeVisible();
  const firstText = await body.innerText();
  await page.getByRole("button", { name: "Et til" }).click();
  await expect.poll(() => body.innerText()).not.toBe(firstText);
});

test("et fejlet billedupload mister ikke citatet, og man kan prøve igen", async ({ page }) => {
  await login(page);
  await page.goto("/ny");
  await page.getByLabel("Citat").fill("Teksten må ikke gå tabt");
  await page.getByTestId("photo-input").setInputFiles(fx("tegning.png"));
  await page.getByLabel("Dato").fill("2026-09-09");

  // Nettet ryger, lige når billedet skal uploades.
  await page.route("**/api/quotes/*/photos", (route) => route.abort());
  await page.getByRole("button", { name: "Gem" }).click();
  await expect(page.getByText("Citatet er gemt, men ét billede kunne ikke uploades.")).toBeVisible();
  // Citatet ER gemt på serveren, selv om billedet fejlede.
  const found = await (await page.request.get("/api/quotes?q=g%C3%A5%20tabt")).json();
  expect(found.total).toBe(1);
  expect(found.items[0].photos).toHaveLength(0);

  // Nettet er tilbage: prøv igen, og billedet kommer med – uden at citatet bliver dubleret.
  await page.unroute("**/api/quotes/*/photos");
  await page.getByRole("button", { name: "Prøv igen" }).click();
  await expect(page.getByText("Guldkorn gemt")).toBeVisible();
  const after = await (await page.request.get("/api/quotes?q=g%C3%A5%20tabt")).json();
  expect(after.total).toBe(1);
  expect(after.items[0].photos).toHaveLength(1);
});

test("tidslinjen henter 30 ad gangen", async ({ page }) => {
  await login(page);
  for (let i = 1; i <= 65; i++) {
    const day = String((i % 28) + 1).padStart(2, "0");
    const res = await page.request.post("/api/quotes", { data: { text: `Portion nummer ${i}`, saidAt: `2025-0${(i % 9) + 1}-${day}`, tags: ["portion"] } });
    expect(res.status()).toBe(201);
  }
  await page.goto("/?tag=portion");
  await expect(page.getByText("65 guldkorn")).toBeVisible();
  await expect(page.getByTestId("quote-card")).toHaveCount(30);
  // Uendelig scroll: når man nærmer sig bunden, hentes de næste 30.
  await page.getByRole("button", { name: "Vis flere" }).scrollIntoViewIfNeeded();
  await expect(page.getByTestId("quote-card")).toHaveCount(60);
  await page.getByRole("button", { name: "Vis flere" }).scrollIntoViewIfNeeded();
  await expect(page.getByTestId("quote-card")).toHaveCount(65);
  await expect(page.getByRole("button", { name: "Vis flere" })).toHaveCount(0);
  // Ingen dubletter, og stadig nyeste først.
  const dates = await page.getByTestId("quote-card").locator(".when").allInnerTexts();
  expect(new Set(await page.getByTestId("quote-card").locator(".quote").allInnerTexts()).size).toBe(65);
  expect(dates[0]).toContain("2025");
});

test("eksport (zip og PDF), tag-ikoner og installation som app", async ({ page }) => {
  await login(page);
  await page.goto("/mere");
  await expect(page.getByText(/Født 1\. april 2024/)).toBeVisible();

  const zip = await page.request.get("/api/export/zip");
  expect(zip.status()).toBe(200);
  expect(zip.headers()["content-disposition"]).toMatch(/guldkorn-eksport-\d{4}-\d{2}-\d{2}\.zip/);
  const zipBody = await zip.body();
  expect(zipBody.subarray(0, 2).toString()).toBe("PK");
  expect(zipBody.includes(Buffer.from("data.json"))).toBe(true);

  const year = new Date().getFullYear();
  const pdf = await page.request.get(`/api/export/pdf?aar=${year}`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");

  // Import af samme fil igen gør ingen skade: alt findes i forvejen og springes over.
  const total = (await (await page.request.get("/api/quotes")).json()).total;
  const imported = await page.request.post("/api/import", { data: zipBody, headers: { "Content-Type": "application/octet-stream" } });
  expect(imported.status()).toBe(200);
  expect((await imported.json()).result).toMatchObject({ quotesAdded: 0, photosAdded: 0 });
  expect((await (await page.request.get("/api/quotes")).json()).total).toBe(total);
  const bad = await page.request.post("/api/import", { data: "ikke en eksport", headers: { "Content-Type": "application/octet-stream" } });
  expect(bad.status()).toBe(400);

  // Ikon på et tag vises på tidslinjen.
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/tags") && r.request().method() === "PUT");
  await page.getByLabel("Ikon for tagget bil").fill("🚗");
  expect((await saved).status()).toBe(200);
  await page.goto("/?tag=bil");
  await expect(page.getByTestId("quote-card").locator(".tag").filter({ hasText: "bil" })).toContainText("🚗");

  // PWA: manifest, ikoner og service worker.
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({ name: "Guldkorn", display: "standalone", start_url: "/" });
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).status()).toBe(200);
  expect((await page.request.get("/icons/apple-touch-icon.png")).status()).toBe(200);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  await expect.poll(() => page.evaluate(async () => Boolean(await navigator.serviceWorker.getRegistration()))).toBe(true);

  // Log ud: bagefter er man ude igen.
  await page.goto("/mere");
  await page.getByRole("button", { name: "Log ud" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});
