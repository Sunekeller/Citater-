import { requireUser } from "@/lib/auth/session";
import { listTrash, purgeExpired } from "@/lib/quotes";
import { TopBar } from "@/components/TopBar";
import { TrashList } from "@/components/TrashList";

export const metadata = { title: "Papirkurv" };

export default async function TrashPage() {
  await requireUser();
  purgeExpired();
  return (
    <div className="page">
      <TopBar title="Papirkurv" />
      <main>
        <TrashList quotes={listTrash()} now={Date.now()} />
      </main>
    </div>
  );
}
