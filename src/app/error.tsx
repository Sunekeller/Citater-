"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="page">
      <main className="empty">
        <p className="big">Noget gik galt</p>
        <p>Prøv igen om lidt.</p>
        <p style={{ marginTop: 20 }}>
          <button type="button" className="btn btn-primary" onClick={reset}>
            Prøv igen
          </button>
        </p>
      </main>
    </div>
  );
}
