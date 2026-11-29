import Link from "next/link";
import { TopBar } from "@/components/TopBar";

export default function NotFound() {
  return (
    <div className="page">
      <TopBar />
      <main className="empty">
        <p className="big">Den side findes ikke</p>
        <p>Måske er guldkornet blevet slettet.</p>
        <p style={{ marginTop: 20 }}>
          <Link className="btn btn-primary" href="/">
            Til tidslinjen
          </Link>
        </p>
      </main>
    </div>
  );
}
