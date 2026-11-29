import { requireUser } from "@/lib/auth/session";
import { emojiMap, getChild, listTags } from "@/lib/quotes";
import { NewQuote } from "@/components/NewQuote";
import { TopBar } from "@/components/TopBar";

export const metadata = { title: "Tilføj guldkorn" };

export default async function NewQuotePage() {
  await requireUser();
  return (
    <div className="page">
      <TopBar title="Nyt guldkorn" />
      <main>
        <NewQuote child={getChild()} allTags={listTags()} emojis={emojiMap()} />
      </main>
    </div>
  );
}
