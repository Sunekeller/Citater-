"use client";

import { useRouter } from "next/navigation";
import type { ChildDTO, EmojiMap, TagInfo } from "@/lib/types";
import { QuoteForm } from "./QuoteForm";

export function NewQuote({ child, allTags, emojis }: { child: ChildDTO; allTags: TagInfo[]; emojis: EmojiMap }) {
  const router = useRouter();
  return (
    <QuoteForm
      child={child}
      allTags={allTags}
      emojis={emojis}
      onCancel={() => (window.history.length > 1 ? router.back() : router.push("/"))}
      onSaved={(id) => {
        // Tilbage til tidslinjen med det nye citat øverst og en kort bekræftelse.
        router.push(`/?gemt=${id}`);
        router.refresh();
      }}
    />
  );
}
