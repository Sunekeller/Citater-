import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { appTimeZone, smtpConfigured } from "@/lib/config";
import { ageLabel } from "@/lib/age";
import { formatDate, todayInZone } from "@/lib/dates";
import { filterOptions, getChild, listTags, quoteCount, trashCount } from "@/lib/quotes";
import { ExportPanel, ImportPanel, LogoutButton, ReminderPanel, TagIconsPanel } from "@/components/MorePanels";
import { TrashIcon } from "@/components/Icons";
import { TopBar } from "@/components/TopBar";

export const metadata = { title: "Mere" };

export default async function MorePage() {
  const user = await requireUser();
  const child = getChild();
  const count = quoteCount();
  const trash = trashCount();
  const { years } = filterOptions();
  const today = todayInZone(appTimeZone());

  return (
    <div className="page">
      <TopBar title="Mere" />
      <main>
        <section className="panel">
          <h2>{child.name}</h2>
          <p>
            Født {formatDate(child.birthDate)} · {ageLabel(child.birthDate, today)} · {count} guldkorn
          </p>
        </section>

        <ExportPanel years={years} />
        <ImportPanel />
        <TagIconsPanel tags={listTags()} />

        <section className="panel">
          <h2>Papirkurv</h2>
          <p>Slettede guldkorn kan gendannes i 30 dage.</p>
          <div className="row">
            <Link className="btn" href="/papirkurv">
              <TrashIcon />
              Åbn papirkurven{trash > 0 ? ` (${trash})` : ""}
            </Link>
          </div>
        </section>

        <ReminderPanel initial={user.notifyWeekly} available={smtpConfigured()} email={user.email} />

        <section className="panel">
          <h2>Konto</h2>
          <p>
            Logget ind som {user.displayName} ({user.email}).
          </p>
          <div className="row">
            <LogoutButton />
          </div>
        </section>
      </main>
    </div>
  );
}
