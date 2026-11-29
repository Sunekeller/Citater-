import Link from "next/link";
import { GrainMark } from "./Icons";
import { BackButton } from "./BackButton";

/** Øverste bjælke. Uden titel vises appens navn; med titel vises en tilbage-knap. */
export function TopBar({ title, children }: { title?: string; children?: React.ReactNode }) {
  return (
    <header className={`topbar${title ? " has-back" : ""}`}>
      {title ? (
        <>
          <BackButton />
          <h1>{title}</h1>
        </>
      ) : (
        <Link href="/" className="wordmark" aria-label="Guldkorn – til tidslinjen">
          <GrainMark />
          Guldkorn
        </Link>
      )}
      {children}
    </header>
  );
}
