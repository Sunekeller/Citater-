"use client";

import { useState } from "react";
import Link from "next/link";
import { ageLabel } from "@/lib/age";
import { formatDate } from "@/lib/dates";
import { apiFetch } from "@/lib/client";
import { photoUrl, type ChildDTO, type QuoteDTO } from "@/lib/types";
import { CloseIcon, SparkleIcon } from "./Icons";
import { LONG_QUOTE } from "./QuoteCard";

/** Ét tilfældigt guldkorn i fuld skærm – til den daglige glæde. */
export function RandomView({ initial, child }: { initial: QuoteDTO | null; child: ChildDTO }) {
  const [quote, setQuote] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function another() {
    setBusy(true);
    try {
      const res = await apiFetch<{ quote: QuoteDTO | null }>(`/api/random${quote ? `?ikke=${quote.id}` : ""}`);
      if (res.quote) setQuote(res.quote);
    } catch {
      /* behold det nuværende */
    } finally {
      setBusy(false);
    }
  }

  const age = quote ? ageLabel(child.birthDate, quote.saidAt) : "";
  return (
    <div className="random">
      <div className="random-top">
        <span>Tilfældigt guldkorn</span>
        <Link href="/" className="icon-btn" aria-label="Luk">
          <CloseIcon />
        </Link>
      </div>
      {quote ? (
        <>
          <main className="random-body" key={quote.id} aria-live="polite">
            {quote.text && <p className={`quote${quote.text.length > LONG_QUOTE ? " is-long" : ""}`}>{quote.text}</p>}
            {quote.photos[0] && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photoUrl(quote.photos[0].id)} alt="" width={quote.photos[0].width} height={quote.photos[0].height} />
            )}
            <div className="meta">
              {quote.context && <p className="context" style={{ marginTop: 0 }}>{quote.context}</p>}
              <p>
                {formatDate(quote.saidAt)}
                {age && ` · ${age}`}
              </p>
            </div>
          </main>
          <div className="random-actions">
            <Link href={`/citat/${quote.id}`} className="btn">
              Åbn
            </Link>
            <button type="button" className="btn btn-primary" onClick={another} disabled={busy}>
              <SparkleIcon />
              Et til
            </button>
          </div>
        </>
      ) : (
        <main className="random-body">
          <div className="empty">
            <p className="big">Ingen guldkorn endnu</p>
            <p>Gem det første, så dukker det op her.</p>
          </div>
        </main>
      )}
    </div>
  );
}
