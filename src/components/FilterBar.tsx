"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { hasFilters, timelineHref, type Filters } from "@/lib/filters";
import type { TagInfo } from "@/lib/types";
import { CloseIcon, HeartIcon, ImageIcon, SearchIcon } from "./Icons";

type Props = {
  filters: Filters;
  years: number[];
  ages: number[];
  tags: TagInfo[];
};

/** Søgning og filtre. Alt afspejles i URL'en, så en visning kan deles. */
export function FilterBar({ filters, years, ages, tags }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [q, setQ] = useState(filters.q ?? "");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const current = useRef(filters);
  current.current = filters;

  function apply(patch: Partial<Filters>) {
    const next = { ...current.current, ...patch };
    current.current = next;
    startTransition(() => router.replace(timelineHref(next), { scroll: false }));
  }

  function onSearch(value: string) {
    setQ(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => apply({ q: value.trim() || undefined }), 300);
  }

  useEffect(() => () => clearTimeout(timer.current), []);
  // Hold søgefeltet i sync, når URL'en ændres udefra (fx "Nulstil" eller tilbage-knappen).
  useEffect(() => {
    setQ((prev) => (prev.trim() === (filters.q ?? "") ? prev : (filters.q ?? "")));
  }, [filters.q]);

  // Vis også valg fra URL'en, der ikke (længere) findes i listerne.
  const yearOptions = filters.year !== undefined && !years.includes(filters.year) ? [filters.year, ...years] : years;
  const ageOptions = filters.age !== undefined && !ages.includes(filters.age) ? [filters.age, ...ages] : ages;
  const tagOptions = filters.tag && !tags.some((t) => t.tag === filters.tag) ? [{ tag: filters.tag, count: 0, emoji: null }, ...tags] : tags;

  return (
    <div className="filters" role="search">
      <div className="search">
        <SearchIcon />
        <input
          type="search"
          value={q}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Søg i guldkorn"
          aria-label="Søg i citater, kontekst og tags"
          enterKeyHint="search"
          autoComplete="off"
        />
        {q && (
          <button type="button" className="icon-btn clear" aria-label="Ryd søgning" onClick={() => onSearch("")}>
            <CloseIcon />
          </button>
        )}
      </div>
      <div className="chips">
        <select
          className={`chip${filters.year !== undefined ? " is-on" : ""}`}
          aria-label="Filtrér på år"
          value={filters.year ?? ""}
          onChange={(e) => apply({ year: e.target.value ? Number(e.target.value) : undefined })}
        >
          <option value="">År</option>
          {yearOptions.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <select
          className={`chip${filters.age !== undefined ? " is-on" : ""}`}
          aria-label="Filtrér på alder"
          value={filters.age ?? ""}
          onChange={(e) => apply({ age: e.target.value === "" ? undefined : Number(e.target.value) })}
        >
          <option value="">Alder</option>
          {ageOptions.map((a) => (
            <option key={a} value={a}>
              {a} år
            </option>
          ))}
        </select>
        <select
          className={`chip${filters.tag ? " is-on" : ""}`}
          aria-label="Filtrér på tag"
          value={filters.tag ?? ""}
          onChange={(e) => apply({ tag: e.target.value || undefined })}
        >
          <option value="">Tag</option>
          {tagOptions.map((t) => (
            <option key={t.tag} value={t.tag}>
              {t.emoji ? `${t.emoji} ` : ""}
              {t.tag}
            </option>
          ))}
        </select>
        <button type="button" className="chip" aria-pressed={Boolean(filters.favorite)} onClick={() => apply({ favorite: filters.favorite ? undefined : true })}>
          <HeartIcon />
          Favoritter
        </button>
        <button type="button" className="chip" aria-pressed={Boolean(filters.withPhotos)} onClick={() => apply({ withPhotos: filters.withPhotos ? undefined : true })}>
          <ImageIcon />
          Kun med billeder
        </button>
        {hasFilters(filters) && (
          <button
            type="button"
            className="chip chip-reset"
            onClick={() => {
              setQ("");
              clearTimeout(timer.current);
              current.current = {};
              startTransition(() => router.replace("/", { scroll: false }));
            }}
          >
            Nulstil
          </button>
        )}
      </div>
    </div>
  );
}
