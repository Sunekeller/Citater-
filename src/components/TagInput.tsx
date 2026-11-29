"use client";

import { normalizeTag } from "@/lib/tags";
import type { EmojiMap, TagInfo } from "@/lib/types";
import { CloseIcon } from "./Icons";

type Props = {
  id: string;
  value: string[];
  onChange: (tags: string[]) => void;
  /**
   * Tekst, der er skrevet, men endnu ikke blevet til et tag. Ejes af formularen, så den kommer med ved gem.
   * (Der laves bevidst ikke et tag, når feltet mister fokus: det ville flytte layoutet midt i et tryk på en anden knap.)
   */
  draft: string;
  onDraftChange: (draft: string) => void;
  suggestions: TagInfo[];
  emojis: EmojiMap;
};

/** Fritekst-tags med forslag fra de tags, der findes i forvejen. */
export function TagInput({ id, value, onChange, draft, onDraftChange, suggestions, emojis }: Props) {
  function add(raw: string) {
    const parts = raw.split(",").map(normalizeTag).filter(Boolean);
    if (parts.length === 0) return;
    const next = [...value];
    for (const t of parts) if (!next.includes(t)) next.push(t);
    onChange(next);
    onDraftChange("");
  }

  const needle = normalizeTag(draft);
  const shown = suggestions
    .filter((s) => !value.includes(s.tag) && (!needle || s.tag.includes(needle)))
    .sort((a, b) => Number(b.tag.startsWith(needle)) - Number(a.tag.startsWith(needle)))
    .slice(0, 8);

  return (
    <>
      <div className="tag-input">
        {value.map((t) => (
          <span key={t} className="tag">
            {emojis[t] && <span aria-hidden="true">{emojis[t]}</span>}
            {t}
            <button type="button" className="tag-remove" aria-label={`Fjern tagget ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}>
              <CloseIcon />
            </button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          value={draft}
          placeholder={value.length === 0 ? "fx bedste, bil, mad" : ""}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          enterKeyHint="done"
          aria-describedby={`${id}-hint`}
          onChange={(e) => (e.target.value.includes(",") ? add(e.target.value) : onDraftChange(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault(); // Enter laver et tag – det gemmer ikke formularen
              add(draft);
            } else if (e.key === "Backspace" && !draft && value.length > 0) {
              onChange(value.slice(0, -1));
            }
          }}
        />
      </div>
      <span id={`${id}-hint`} className="visually-hidden">
        Adskil flere tags med komma eller Enter.
      </span>
      {shown.length > 0 && (
        <div className="suggestions" aria-label="Forslag til tags">
          {shown.map((s) => (
            // onMouseDown forhindrer, at feltet mister fokus (og tastaturet lukker) før klikket.
            <button key={s.tag} type="button" className="tag" onMouseDown={(e) => e.preventDefault()} onClick={() => add(s.tag)}>
              {s.emoji && <span aria-hidden="true">{s.emoji}</span>}
              {s.tag}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
