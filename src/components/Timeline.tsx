"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ageLabel } from "@/lib/age";
import { formatMonth, monthEnd, monthKey, parseDate } from "@/lib/dates";
import { apiFetch, errorMessage } from "@/lib/client";
import type { ChildDTO, EmojiMap, QuoteDTO } from "@/lib/types";
import { QuoteCard } from "./QuoteCard";

type Props = {
  initial: QuoteDTO[];
  total: number;
  /** Filtrene som query-streng (uden ?), bruges når flere hentes. */
  query: string;
  child: ChildDTO;
  emojis: EmojiMap;
  today: string;
};

/** Kronologisk liste, nyeste øverst, grupperet pr. måned. Henter 30 ad gangen ("uendelig scroll" + knap). */
export function Timeline({ initial, total, query, child, emojis, today }: Props) {
  const [items, setItems] = useState(initial);
  const [count, setCount] = useState(total);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const sentinel = useRef<HTMLDivElement>(null);
  const busy = useRef(false);

  const loadMore = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams(query);
      params.set("offset", String(items.length));
      const data = await apiFetch<{ items: QuoteDTO[]; total: number }>(`/api/quotes?${params}`);
      setItems((prev) => {
        const seen = new Set(prev.map((q) => q.id));
        return [...prev, ...data.items.filter((q) => !seen.has(q.id))];
      });
      setCount(data.items.length === 0 ? items.length : data.total);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, [items.length, query]);

  const hasMore = items.length < count;

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore || error) return;
    const io = new IntersectionObserver((entries) => entries[0].isIntersecting && loadMore(), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loadMore, error]);

  const groups: { key: string; title: string; age: string; quotes: QuoteDTO[] }[] = [];
  for (const q of items) {
    const key = monthKey(q.saidAt);
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) {
      const { y, m } = parseDate(q.saidAt);
      const end = monthEnd(y, m);
      g = { key, title: formatMonth(y, m), age: ageLabel(child.birthDate, end > today ? today : end), quotes: [] };
      groups.push(g);
    }
    g.quotes.push(q);
  }

  return (
    <div>
      {groups.map((g) => (
        <section key={g.key} aria-label={g.title}>
          <h2 className="month">
            {g.title}
            {g.age && <span>· {g.age}</span>}
          </h2>
          <div className="stack">
            {g.quotes.map((q) => (
              <QuoteCard key={q.id} quote={q} child={child} emojis={emojis} />
            ))}
          </div>
        </section>
      ))}
      {error && (
        <p className="error" role="alert" style={{ marginTop: 16 }}>
          {error}
        </p>
      )}
      {hasMore && (
        <div className="load-more" ref={sentinel}>
          <button type="button" className="btn" onClick={loadMore} disabled={loading}>
            {loading ? "Henter…" : "Vis flere"}
          </button>
        </div>
      )}
    </div>
  );
}
