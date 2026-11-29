import { requireUser } from "@/lib/auth/session";
import { getChild, randomQuote } from "@/lib/quotes";
import { RandomView } from "@/components/RandomView";

export const metadata = { title: "Tilfældigt guldkorn" };

export default async function RandomPage() {
  await requireUser();
  return <RandomView initial={randomQuote()} child={getChild()} />;
}
