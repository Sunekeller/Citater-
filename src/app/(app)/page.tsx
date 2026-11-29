import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { appTimeZone } from "@/lib/config";
import { todayInZone, yearsAgoLabel } from "@/lib/dates";
import { filtersToParams, hasFilters, parseFilters } from "@/lib/filters";
import { emojiMap, filterOptions, getChild, getQuote, listQuotes, listTags, onThisDay } from "@/lib/quotes";
import { FilterBar } from "@/components/FilterBar";
import { MoreIcon, PlusIcon, SparkleIcon } from "@/components/Icons";
import { QuoteCard } from "@/components/QuoteCard";
import { Timeline } from "@/components/Timeline";
import { Toast } from "@/components/Toast";
import { TopBar } from "@/components/TopBar";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function TimelinePage({ searchParams }: Props) {
  await requireUser();
  const sp = await searchParams;
  const filters = parseFilters(sp);
  const filtered = hasFilters(filters);
  const child = getChild();
  const { items, total } = listQuotes(filters);
  const { years, ages } = filterOptions();
  const tags = listTags();
  const emojis = emojiMap();
  const today = todayInZone(appTimeZone());
  const memories = filtered ? [] : onThisDay(today);
  const query = filtersToParams(filters).toString();

  // Ny nøgle, når data ændrer sig, så listen i browseren starter forfra med de friske citater.
  const version = `${query}|${total}|${items.map((q) => `${q.id}:${q.updatedAt}`).join(",")}`;

  // Lige gemt: vis det nye citat øverst, også hvis det er dateret tilbage i tiden.
  const savedId = typeof sp.gemt === "string" ? sp.gemt : undefined;
  const saved = savedId && items[0]?.id !== savedId ? getQuote(savedId) : null;

  return (
    <div className="page has-fab">
      <TopBar>
        <Link href="/tilfaeldig" className="icon-btn" aria-label="Tilfældigt guldkorn" title="Tilfældigt guldkorn">
          <SparkleIcon />
        </Link>
        <Link href="/mere" className="icon-btn" aria-label="Mere: eksport, tags og indstillinger" title="Mere">
          <MoreIcon />
        </Link>
      </TopBar>

      <main>
        <FilterBar filters={filters} years={years} ages={ages} tags={tags} />

        {filtered && (
          <p className="result-count" aria-live="polite">
            {total === 0 ? "Ingen guldkorn matcher" : total === 1 ? "1 guldkorn" : `${total} guldkorn`}
          </p>
        )}

        {saved && (
          <section className="callout" aria-label="Lige gemt">
            <h2>Lige gemt</h2>
            <QuoteCard quote={saved} child={child} emojis={emojis} />
          </section>
        )}

        {memories.length > 0 && (
          <section className="callout" aria-label="På denne dag">
            <h2>
              <SparkleIcon width={18} height={18} />
              På denne dag
            </h2>
            <div className="stack">
              {memories.map((q) => (
                <QuoteCard key={q.id} quote={q} child={child} emojis={emojis} label={yearsAgoLabel(q.saidAt, today)} />
              ))}
            </div>
          </section>
        )}

        {items.length === 0 ? (
          <div className="empty">
            {filtered ? (
              <>
                <p className="big">Ingen guldkorn her</p>
                <p>Prøv at fjerne et filter eller søge på noget andet.</p>
              </>
            ) : (
              <>
                <p className="big">Her kommer {child.name}s guldkorn</p>
                <p>Tryk på knappen herunder, næste gang der bliver sagt noget, I ikke vil glemme.</p>
              </>
            )}
          </div>
        ) : (
          <Timeline key={version} initial={items} total={total} query={query} child={child} emojis={emojis} today={today} />
        )}
      </main>

      <div className="fab-wrap">
        <Link href="/ny" className="fab">
          <PlusIcon />
          Tilføj guldkorn
        </Link>
      </div>
      <Toast />
    </div>
  );
}
