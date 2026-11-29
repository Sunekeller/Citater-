"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, errorMessage } from "@/lib/client";
import type { TagInfo } from "@/lib/types";
import { DownloadIcon, UploadIcon } from "./Icons";

export function ExportPanel({ years }: { years: number[] }) {
  const [year, setYear] = useState("");
  return (
    <section className="panel">
      <h2>Eksport</h2>
      <p>Hent hele samlingen som backup, eller som PDF i A5 – klar til tryk som fotobog.</p>
      <div className="row">
        <a className="btn" href="/api/export/zip" download>
          <DownloadIcon />
          Backup (JSON + billeder)
        </a>
      </div>
      <div className="row">
        <select className="input" aria-label="Vælg år til PDF" value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="">Hele samlingen</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <a className="btn" href={year ? `/api/export/pdf?aar=${year}` : "/api/export/pdf"} download data-testid="pdf-link">
          <DownloadIcon />
          Hent PDF
        </a>
      </div>
    </section>
  );
}

type ImportResult = {
  quotesAdded: number;
  quotesSkipped: number;
  photosAdded: number;
  photosMissing: number;
  usersCreated: number;
  warnings: string[];
};

export function ImportPanel() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const res = await apiFetch<{ result: ImportResult }>("/api/import", {
        method: "POST",
        body: file,
        headers: { "Content-Type": "application/octet-stream" },
      });
      setResult(res.result);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <section className="panel">
      <h2>Import</h2>
      <p>Indlæs en backup fra Guldkorn (zip-filen fra eksport). Guldkorn, der allerede findes, springes over.</p>
      <div className="row">
        <label className="btn" style={busy ? { opacity: 0.55, pointerEvents: "none" } : undefined}>
          <UploadIcon />
          {busy ? "Importerer…" : "Vælg backup-fil"}
          <input
            ref={input}
            className="visually-hidden"
            type="file"
            accept=".zip,.json,application/zip,application/json"
            data-testid="import-input"
            disabled={busy}
            onChange={(e) => upload(e.target.files?.[0])}
          />
        </label>
      </div>
      {error && (
        <p className="error" role="alert" style={{ marginTop: 12 }}>
          {error}
        </p>
      )}
      {result && (
        <div className="notice" role="status" style={{ marginTop: 12 }} data-testid="import-result">
          <p style={{ color: "inherit" }}>
            Importeret: {result.quotesAdded} guldkorn og {result.photosAdded} billeder.
            {result.quotesSkipped > 0 && ` ${result.quotesSkipped} fandtes i forvejen eller blev sprunget over.`}
            {result.photosMissing > 0 && ` ${result.photosMissing} billeder manglede i filen.`}
          </p>
          {result.warnings.map((w) => (
            <p key={w} style={{ color: "inherit", marginTop: 6 }}>
              {w}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}

export function TagIconsPanel({ tags }: { tags: TagInfo[] }) {
  const router = useRouter();
  const [error, setError] = useState("");

  async function save(tag: string, emoji: string) {
    setError("");
    try {
      await apiFetch("/api/tags", { method: "PUT", json: { tag, emoji }, keepalive: true });
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <section className="panel">
      <h2>Tags og ikoner</h2>
      {tags.length === 0 ? (
        <p>Der er ingen tags endnu. De opstår, når I skriver dem på et guldkorn.</p>
      ) : (
        <>
          <p>Giv et tag et lille ikon – skriv en emoji i feltet.</p>
          {error && (
            <p className="error" role="alert" style={{ marginTop: 10 }}>
              {error}
            </p>
          )}
          <ul className="list">
            {tags.map((t) => (
              <li key={t.tag}>
                <input
                  className="input emoji-input"
                  defaultValue={t.emoji ?? ""}
                  aria-label={`Ikon for tagget ${t.tag}`}
                  placeholder="＋"
                  maxLength={16}
                  // Gemmes med det samme, så man ikke skal trykke på noget bagefter.
                  onChange={(e) => void save(t.tag, e.target.value.trim())}
                />
                <a className="grow" href={`/?tag=${encodeURIComponent(t.tag)}`}>
                  {t.tag}
                </a>
                <small>{t.count}</small>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function ReminderPanel({ initial, available, email }: { initial: boolean; available: boolean; email: string }) {
  const [on, setOn] = useState(initial);
  const [error, setError] = useState("");

  async function toggle(next: boolean) {
    setOn(next);
    setError("");
    try {
      await apiFetch("/api/settings", { method: "PATCH", json: { notifyWeekly: next } });
    } catch (err) {
      setOn(!next);
      setError(errorMessage(err));
    }
  }

  return (
    <section className="panel">
      <h2>Påmindelse</h2>
      <label className="switch">
        <input type="checkbox" checked={on} disabled={!available} onChange={(e) => toggle(e.target.checked)} />
        <span>Send mig en mail, hvis jeg ikke har gemt et guldkorn i 7 dage</span>
      </label>
      <p>{available ? `Sendes højst én gang om ugen til ${email}.` : "Kræver, at der er sat en mailserver op (SMTP – se README)."}</p>
      {error && (
        <p className="error" role="alert" style={{ marginTop: 10 }}>
          {error}
        </p>
      )}
    </section>
  );
}

export function LogoutButton() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await apiFetch("/api/logout", { method: "POST" });
        } finally {
          window.location.href = "/login";
        }
      }}
    >
      Log ud
    </button>
  );
}
