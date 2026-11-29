import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { emojiMap, getChild, getQuote, listTags } from "@/lib/quotes";
import { QuoteDetail } from "@/components/QuoteDetail";
import { TopBar } from "@/components/TopBar";

type Props = { params: Promise<{ id: string }> };

export default async function QuotePage({ params }: Props) {
  await requireUser();
  const { id } = await params;
  const quote = getQuote(id, { includeDeleted: true });
  if (!quote || (!quote.text && quote.photos.length === 0)) notFound();
  return (
    <div className="page">
      <TopBar title="Guldkorn" />
      <main>
        <QuoteDetail key={quote.updatedAt + quote.deletedAt} quote={quote} child={getChild()} emojis={emojiMap()} allTags={listTags()} />
      </main>
    </div>
  );
}
