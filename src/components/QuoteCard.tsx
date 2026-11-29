import Link from "next/link";
import { ageLabel } from "@/lib/age";
import { formatDate } from "@/lib/dates";
import { timelineHref } from "@/lib/filters";
import { photoUrl, type ChildDTO, type EmojiMap, type QuoteDTO } from "@/lib/types";
import { FavoriteButton } from "./FavoriteButton";

export const LONG_QUOTE = 220;

export function TagChip({ tag, emojis, link = true }: { tag: string; emojis: EmojiMap; link?: boolean }) {
  const content = (
    <>
      {emojis[tag] && <span aria-hidden="true">{emojis[tag]}</span>}
      {tag}
    </>
  );
  return link ? (
    <Link className="tag" href={timelineHref({ tag })}>
      {content}
    </Link>
  ) : (
    <span className="tag">{content}</span>
  );
}

export function QuoteCard({
  quote,
  child,
  emojis,
  label,
}: {
  quote: QuoteDTO;
  child: ChildDTO;
  emojis: EmojiMap;
  label?: string;
}) {
  const age = ageLabel(child.birthDate, quote.saidAt);
  const n = quote.photos.length;
  return (
    <article className="card" data-testid="quote-card">
      <Link className="card-link" href={`/citat/${quote.id}`} aria-label={`Åbn guldkorn fra ${formatDate(quote.saidAt)}`} />
      {label && <span className="ago">{label}</span>}
      {quote.text && <p className={`quote${quote.text.length > LONG_QUOTE ? " is-long" : ""}`}>{quote.text}</p>}
      {n > 0 && (
        <div className={`thumbs n${n}`}>
          {quote.photos.map((p) => (
            <div
              key={p.id}
              className="thumb"
              // Ét billede vises i sit eget format (højst 280 px højt); flere vises som kvadrater.
              style={n === 1 ? { aspectRatio: `${p.width} / ${p.height}`, width: `min(100%, ${Math.round((280 * p.width) / p.height)}px)` } : undefined}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoUrl(p.id, "thumb")} alt="" loading="lazy" decoding="async" />
            </div>
          ))}
        </div>
      )}
      {quote.context && <p className="context">{quote.context}</p>}
      {quote.tags.length > 0 && (
        <div className="tags">
          {quote.tags.map((t) => (
            <TagChip key={t} tag={t} emojis={emojis} />
          ))}
        </div>
      )}
      <footer className="card-meta">
        <span className="when">
          {formatDate(quote.saidAt)}
          {age && ` · ${age}`}
        </span>
        <span className="by">{quote.createdBy.name}</span>
        <FavoriteButton id={quote.id} initial={quote.isFavorite} />
      </footer>
    </article>
  );
}
