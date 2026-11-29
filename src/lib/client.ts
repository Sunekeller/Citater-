/** Lille fetch-hjælper til klienten: JSON ind/ud og danske fejlbeskeder. */
export async function apiFetch<T = unknown>(url: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (json !== undefined) {
    headers.set("Content-Type", "application/json");
    rest.body = JSON.stringify(json);
  }
  let res: Response;
  try {
    res = await fetch(url, { ...rest, headers, credentials: "same-origin" });
  } catch {
    throw new Error("Ingen forbindelse. Tjek nettet og prøv igen.");
  }
  if (res.status === 401 && !url.startsWith("/api/login")) {
    window.location.href = "/login";
    throw new Error("Du er blevet logget ud.");
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* intet JSON-svar */
  }
  if (!res.ok) {
    const message = (data as { error?: string } | null)?.error;
    throw new Error(message || "Noget gik galt. Prøv igen.");
  }
  return data as T;
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Noget gik galt. Prøv igen.";
}
