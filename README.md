# Guldkorn

En privat webapp, hvor to forældre gemmer deres barns citater og billeder i en fælles tidslinje.
Bygget til at blive brugt i øjeblikket på telefonen: åbn appen, tryk **Tilføj guldkorn**, skriv, gem.

- **Tidslinje** – nyeste øverst, grupperet pr. måned med barnets alder, søgning og filtre (år, alder, tag, favoritter, kun med billeder). Filtrene står i URL'en, så en visning kan deles.
- **Tilføj / redigér** – citat, dato, kontekst, tags og op til 5 billeder (JPEG, PNG, WebP, HEIC). Et billede kan også gemmes uden tekst.
- **Tilfældigt guldkorn** og **På denne dag**.
- **Papirkurv** – slettede guldkorn kan gendannes i 30 dage.
- **Eksport** – fuld backup (JSON + billeder) der kan importeres igen, og PDF i A5 til tryk som fotobog.
- **PWA** – kan lægges på hjemmeskærmen på iOS og Android og åbner i fuld skærm.

Alt kører i én Docker-container med én database-fil og én billedmappe. Ingen eksterne tjenester, ingen tracking, ingen tredjeparts-scripts eller -fonts.

**Teknik:** Next.js 16 (App Router, TypeScript) · SQLite via Drizzle · sharp til billedbehandling · PDFKit til PDF · Vitest og Playwright til tests.

---

## Indhold

1. [Kom i gang med Docker](#kom-i-gang-med-docker)
2. [Miljøvariabler](#miljøvariabler)
3. [Brugere og barn](#brugere-og-barn)
4. [Backup og gendannelse](#backup-og-gendannelse)
5. [Eksport, import og flytning til en ny installation](#eksport-import-og-flytning-til-en-ny-installation)
6. [HTTPS og reverse proxy](#https-og-reverse-proxy)
7. [Læg appen på hjemmeskærmen](#læg-appen-på-hjemmeskærmen)
8. [Lokal udvikling](#lokal-udvikling)
9. [Tests](#tests)
10. [Sådan er appen bygget](#sådan-er-appen-bygget)
11. [Valg og afgrænsninger](#valg-og-afgrænsninger)

---

## Kom i gang med Docker

Kræver Docker med Compose.

```bash
cp .env.example .env      # ret e-mails, adgangskoder, barnets navn og fødselsdato
docker compose up -d --build
```

Appen kører nu på `http://localhost:3000` (eller den port, du har sat i `HOST_PORT`).

Første gang containeren starter, sker dette automatisk:

1. Databasen oprettes i `./data/guldkorn.db`, og billedmappen i `./data/photos/`.
2. De to brugere og barnet fra `.env` oprettes (seed).

Se, at det gik godt:

```bash
docker compose logs guldkorn
# [seed] Bruger oprettet: Mor <mor@example.com>
# [seed] Bruger oprettet: Far <far@example.com>
# [seed] Barn oprettet: Aksel, født 2024-04-01
```

> **Uden HTTPS?** Login-cookien sendes som standard kun over HTTPS. Vil du prøve appen på
> `http://192.168.x.x:3000` fra telefonen, før du har sat HTTPS op, så sæt `COOKIE_SECURE=false` i `.env`
> og kør `docker compose up -d` igen. Sæt den tilbage til `true`, når appen ligger bag HTTPS.

Opdatering til en ny version: `git pull && docker compose up -d --build`. Databasen opgraderes selv ved opstart.

Alle data ligger i mappen `./data`. Containeren kan slettes og genskabes uden at miste noget.

---

## Miljøvariabler

Alle hemmeligheder og indstillinger sættes i `.env` (se `.env.example`).

| Variabel | Standard | Beskrivelse |
| --- | --- | --- |
| `USER1_EMAIL`, `USER1_PASSWORD`, `USER1_NAME` | – | Første forælder. Adgangskoden skal være mindst 8 tegn. Navnet vises på kortene, fx "Mor". |
| `USER2_EMAIL`, `USER2_PASSWORD`, `USER2_NAME` | – | Anden forælder. (`USER3_…` op til `USER6_…` virker også.) |
| `CHILD_NAME` | – | Barnets navn. |
| `CHILD_BIRTH_DATE` | – | Fødselsdato som `ÅÅÅÅ-MM-DD`. Bruges til at beregne alder. |
| `SESSION_SECRET` | laves automatisk | Hemmelighed til signering af login-cookies, mindst 32 tegn (`openssl rand -hex 32`). Er den tom, laver appen selv én og gemmer den i `data/.session-secret`. |
| `COOKIE_SECURE` | `true` i produktion | Sæt til `false`, hvis appen bruges uden HTTPS. |
| `APP_URL` | `http://localhost:3000` | Appens adresse. Bruges i links i påmindelses-mails. |
| `APP_TIMEZONE` | `Europe/Copenhagen` | Tidszone for "i dag" og "På denne dag". |
| `HOST_PORT` | `3000` | Porten på værtsmaskinen (kun docker-compose). |
| `DATA_DIR` | `./data` (`/data` i Docker) | Mappe med `guldkorn.db` og `photos/`. |
| `BACKUP_DIR` | `./backups` (`/backups` i Docker) | Hvor `npm run backup` gemmer zip-filer. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | – | Valgfrit: mailserver til den ugentlige påmindelse. Uden `SMTP_HOST` er påmindelser slået helt fra. |

---

## Brugere og barn

Brugere oprettes **ikke** i appen, men ud fra `.env`. Seed køres automatisk ved hver opstart, og kan også køres i hånden:

```bash
docker compose exec -u node guldkorn npm run seed
```

`.env` er sandheden, og seed kan køres igen og igen:

- **Skift adgangskode:** ret `USERn_PASSWORD` i `.env` og kør `docker compose up -d`. (Alle enheder, der var logget ind med den gamle kode, bliver logget ud.)
- **Ret visningsnavn, barnets navn eller fødselsdato:** ret i `.env` og genstart. Alder gemmes aldrig, men beregnes ved visning, så en rettet fødselsdato slår igennem på alle citater med det samme.
- **Ny bruger:** tilføj `USER3_EMAIL` osv. og genstart.

En session huskes på enheden i 90 dage og fornyes automatisk, når appen bruges, så man i praksis ikke skal logge ind igen.

---

## Backup og gendannelse

### Tag en backup

```bash
docker compose exec -u node guldkorn npm run backup
# Backup gemt: /backups/guldkorn-backup-2026-11-29-0900.zip (12.3 MB, 84 billedfiler)
```

Zip-filen lander i `./backups` på værtsmaskinen og indeholder:

- `guldkorn.db` – hele databasen (taget med SQLites egen backup-funktion, så den er konsistent, selv om appen kører imens)
- `photos/` – alle billeder og thumbnails
- `.session-secret` – hvis appen selv har lavet sessionshemmeligheden

Kopiér filen et andet sted hen (NAS, ekstern disk, sky). En natlig backup kan fx laves med cron på værten:

```cron
0 3 * * * cd /sti/til/guldkorn && docker compose exec -T -u node guldkorn npm run backup
```

Fordi alt ligger i én mappe, kan du også bare stoppe containeren og kopiere `./data` – det er lige så gyldigt.

### Gendan fra en backup

1. Stop appen: `docker compose stop`
2. Læg zip-filen i `./backups` og kør:

   ```bash
   docker compose run --rm guldkorn npm run restore -- /backups/guldkorn-backup-2026-11-29-0900.zip
   ```

3. Start igen: `docker compose up -d`

Scriptet overskriver ikke blindt: findes der allerede en database, flyttes den og billederne til
`data/foer-gendannelse-<tidspunkt>/`, før backuppen pakkes ud. Slet den mappe, når du har set, at alt er, som det skal være.

Vil du gendanne i hånden, er det nok at pakke zip-filen ud i en tom `./data`-mappe.

---

## Eksport, import og flytning til en ny installation

Under **Mere** i appen:

- **Backup (JSON + billeder)** henter en zip med `data.json` (alle citater, tags, ikoner, brugernavne og barn – ingen adgangskoder) og `photos/<id>.jpg` (de gemte billeder i fuld størrelse). Formatet er bevidst simpelt og læsbart, så samlingen kan overleve appen.
- **Hent PDF** laver en bog i A5 – ét år ad gangen eller hele samlingen – med forside, månedsoverskrifter, citater i kronologisk rækkefølge og billeder inline.
- **Import** indlæser en eksport-zip igen. Guldkorn, der findes i forvejen, springes over, så man kan trygt importere den samme fil to gange.

Flyt til en ny installation:

1. Eksportér zip-filen fra den gamle.
2. Start den nye med samme `USERn_EMAIL` og `CHILD_BIRTH_DATE` i `.env`.
3. Log ind og importér filen under **Mere → Import**.

"Oprettet af" bevares ved at matche brugere på e-mail. Findes en bruger fra eksporten ikke i den nye installation, oprettes den uden adgangskode (kan ikke logge ind, før den får en via `.env`).

Meget store filer kan også importeres fra kommandolinjen:

```bash
docker compose cp guldkorn-eksport-2026-11-29.zip guldkorn:/tmp/eksport.zip
docker compose exec -u node guldkorn npm run import -- /tmp/eksport.zip
```

> Forskellen på de to: **`npm run backup`** er en tro kopi af databasen og billedmappen (hurtigst at gendanne).
> **Eksport** er et åbent format, der kan flettes ind i en anden installation og læses af andre programmer.

---

## HTTPS og reverse proxy

Appen taler HTTP på port 3000 og er tænkt til at stå bag en reverse proxy, der klarer HTTPS. Eksempel med Caddy:

```caddy
guldkorn.example.com {
    reverse_proxy localhost:3000
    request_body {
        max_size 600MB   # plads til import af en stor backup
    }
}
```

Med nginx: `proxy_pass http://127.0.0.1:3000;`, `proxy_set_header Host $host;`, `proxy_set_header X-Forwarded-For $remote_addr;` og `client_max_body_size 600m;`.

Husk `COOKIE_SECURE=true` (standard) og `APP_URL=https://guldkorn.example.com`.

Sikkerhed i korte træk:

- Alt kræver login – sider, API og hver eneste billedfil. Billeder serveres kun gennem appen, aldrig som statiske filer.
- Adgangskoder hashes med bcrypt. Login er begrænset til 5 forkerte forsøg pr. 15 minutter pr. adresse og e-mail.
- Session-cookien er `HttpOnly`, `Secure` og `SameSite=Lax`, og skrivende kald fra andre websteder afvises.

---

## Læg appen på hjemmeskærmen

- **iPhone (Safari):** åbn appen → Del-knappen → **Føj til hjemmeskærm**.
- **Android (Chrome):** åbn appen → menuen ⋮ → **Installér app** / **Føj til startskærm**.

Appen åbner derefter i fuld skærm uden browserens adresselinje. Holder du fingeren på ikonet (Android), er der genveje til "Tilføj guldkorn" og "Tilfældigt guldkorn".
Appen kræver netforbindelse; offline-brug er ikke en del af version 1.

---

## Lokal udvikling

Kræver Node.js 22 eller nyere.

```bash
npm install
cp .env.example .env        # sæt COOKIE_SECURE=false til lokal brug
npm run dev                 # http://localhost:3000
```

Databasen og billederne lander i `./data`. Brugere og barn oprettes fra `.env`, når serveren starter.

| Kommando | Hvad den gør |
| --- | --- |
| `npm run dev` | Udviklingsserver |
| `npm run build` / `npm run start` | Produktionsbyg og -server |
| `npm run seed` | Opret/ajourfør brugere og barn fra `.env` |
| `npm run backup [mappe]` | Zip med database + billeder |
| `npm run restore -- <zip>` | Gendan fra backup |
| `npm run import -- <fil>` | Importér en eksport-zip eller `data.json` |
| `npm run typecheck` | TypeScript-tjek |
| `npm test` | Enhedstests (Vitest) |
| `npm run test:e2e` | End-to-end-tests (Playwright) |
| `npm run db:generate` | Lav en ny migrering efter ændringer i `src/lib/db/schema.ts` |
| `npm run icons` | Gendan app-ikonerne i `public/icons` |

---

## Tests

```bash
npm test             # enhedstests
npx playwright install chromium   # kun første gang
npm run test:e2e     # bygger appen, starter den med en tom datamappe og kører flowene i en 375 px mobil-viewport
```

**Enhedstests** dækker aldersberegning, tag-normalisering, søgning, filtre, papirkurv, billedbehandling
(nedskalering, HEIC, EXIF-fjernelse), eksport/import som rundtur til en ny installation, PDF, sessioner,
rate limiting, seed og påmindelser. En test sikrer desuden, at alle API-ruter kræver login.

**E2E-testen** dækker bl.a. login → tilføj citat med tre billeder (heraf ét HEIC) → se det på tidslinjen med rigtig alder,
at billeder ikke kan hentes uden login, søgning på "måne", filtre i URL'en, redigering, papirkurv og gendannelse,
at et fejlet upload ikke mister citatet, portioner af 30, eksport og PWA-manifest.

E2E-testen kan også køres mod en kørende Docker-container. Den skal være frisk og tom og have testens adgangskoder
(`e2e-hemmelig-mor` / `e2e-hemmelig-far` for `mor@example.com` / `far@example.com`, barn født `2024-04-01`, `COOKIE_SECURE=false`):

```bash
E2E_BASE_URL=http://localhost:3000 npm run test:e2e
```

---

## Sådan er appen bygget

```
src/
  proxy.ts                 Første værn: ingen side eller API uden gyldig session-cookie
  instrumentation.ts       Kører ved serverstart: migrering, seed, oprydning
  app/
    (app)/                 Sider, der kræver login
      page.tsx               Tidslinje
      ny/                    Tilføj
      citat/[id]/            Citat-detalje (vis, redigér, slet)
      tilfaeldig/            Tilfældigt guldkorn
      papirkurv/             Papirkurv
      mere/                  Eksport, import, tag-ikoner, påmindelse, log ud
    login/
    api/                   JSON-API. Alle ruter er pakket ind i api() fra src/lib/api.ts
  components/              React-komponenter
  lib/
    db/                    Drizzle-skema og forbindelse
    auth/                  Session-token, adgangskoder, rate limiting
    quotes.ts              Al læsning og skrivning af citater
    photos.ts              Billedbehandling og lagring
    export.ts, import.ts   JSON/zip-format
    pdf.ts                 PDF i A5
    age.ts, dates.ts, tags.ts, search.ts, filters.ts
drizzle/                   SQL-migreringer (køres automatisk ved opstart)
scripts/                   seed, backup, restore, import, ikoner
tests/                     unit/ og e2e/
```

### Datamodel

Fire tabeller som i kravspecifikationen – `user`, `child`, `quote`, `photo` – plus den lille `tag_icon` (valgfrit ikon pr. tag).

- **Alder** gemmes ikke. Den beregnes som `said_at − birth_date` ved visning.
- **Tags** gemmes som en JSON-liste på citatet og normaliseres ved gem: små bogstaver, ingen mellemrum i kanterne ("Bedste" og "bedste " er samme tag).
- **Søgning** er simpel `LIKE`-søgning i en afledt kolonne (`search_text`) med citat, kontekst og tags i små bogstaver. Sådan matcher "måne" også "Månen" – SQLite kan ikke selv sammenligne æ, ø og å uafhængigt af store/små bogstaver.
- **Papirkurv:** `deleted_at` sættes ved sletning. Citater ældre end 30 dage i papirkurven slettes permanent (inkl. billedfiler) ved opstart og derefter hver time.
- **Datamodellen understøtter flere børn** (`quote.child_id`), men brugerfladen i v1 er til ét barn.

### Billeder

Ved upload bliver et billede:

1. læst (JPEG, PNG, WebP direkte; HEIC/HEIF afkodes med libheif),
2. roteret efter EXIF-orientering og nedskaleret til maks. 2000 px på længste side,
3. gemt som JPEG i kvalitet 85 – **uden** EXIF, GPS eller andre metadata,
4. suppleret med en thumbnail på 400 px til tidslinjen.

Optagelsesdatoen fra EXIF læses, før den fjernes (`photo.taken_at`), og foreslås som citatets dato, hvis man ikke selv har rørt datofeltet.

**Robusthed:** citatet gemmes altid først, og billederne uploades bagefter ét ad gangen. Fejler et upload, er teksten i sikkerhed, og man kan trykke "Prøv igen".

---

## Valg og afgrænsninger

Ting, kravspecifikationen lod stå åbne, og hvad der er valgt:

- **PDF laves med PDFKit**, ikke en headless browser. Det holder Docker-imaget lille og robust. Skrifttypen (Fraunces) dækker vesteuropæiske tegn; emoji i citater udelades i PDF'en.
- **Thumbnails er 400 px** som specificeret. På skærme med meget høj opløsning kan et enkelt bredt billede derfor se en smule blødt ud på tidslinjen; i detaljevisningen bruges altid det store billede.
- **Sessioner er signerede cookies** uden en session-tabel. "Log ud" gælder den enhed, man sidder ved; skift adgangskode for at logge alle enheder ud.
- **Notifikationer** (lavt prioriteret i specifikationen) findes som en valgfri ugentlig e-mail pr. bruger, slået fra som standard, og kun hvis en mailserver er sat op. Push-notifikationer er ikke lavet.
- **"Månedens alder"** i overskrifterne er barnets alder ved månedens udgang (eller i dag for den aktuelle måned).
- **Database uden WAL**, så databasen altid er præcis én fil.

Bevidst udeladt i version 1 (som i specifikationen): deling med andre, flere børn i brugerfladen, video og lyd, offline-brug, native apps, AI-funktioner og sociale funktioner.

Skrifttypen Fraunces ligger i `assets/fonts` under SIL Open Font License (se `assets/fonts/LICENSE-Fraunces.txt`).
