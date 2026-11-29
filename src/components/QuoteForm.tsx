"use client";

import { useEffect, useRef, useState } from "react";
import { ageLabel } from "@/lib/age";
import { exifToDate, isValidDate, todayLocal } from "@/lib/dates";
import { apiFetch, errorMessage } from "@/lib/client";
import { normalizeTags } from "@/lib/tags";
import { photoUrl, type ChildDTO, type EmojiMap, type PhotoDTO, type QuoteDTO, type TagInfo } from "@/lib/types";
import { BackIcon, CameraIcon, CloseIcon, ForwardIcon, ImageIcon } from "./Icons";
import { TagInput } from "./TagInput";

const MAX_PHOTOS = 5;

// Nøgler til nye billeder i listen. Bevidst ikke crypto.randomUUID(): den findes kun over HTTPS,
// og appen skal også virke på http://192.168.x.x på hjemmenetværket.
let keyCounter = 0;

type Item =
  | { kind: "existing"; key: string; id: string }
  | { kind: "new"; key: string; file: File; url: string; id?: string; failed?: string };

type Props = {
  child: ChildDTO;
  allTags: TagInfo[];
  emojis: EmojiMap;
  /** Angives ved redigering. */
  quote?: QuoteDTO;
  /** Kaldes når alt er gemt. */
  onSaved: (quoteId: string) => void;
  onCancel: () => void;
};

/**
 * Formular til både "Tilføj" og "Redigér".
 * Robusthed: citatet gemmes altid først; billeder uploades bagefter ét ad gangen.
 * Fejler et upload, er teksten allerede i sikkerhed, og man kan prøve igen.
 */
export function QuoteForm({ child, allTags, emojis, quote, onSaved, onCancel }: Props) {
  const editing = Boolean(quote);
  const [text, setText] = useState(quote?.text ?? "");
  const [saidAt, setSaidAt] = useState(quote?.saidAt ?? "");
  const [context, setContext] = useState(quote?.context ?? "");
  const [tags, setTags] = useState<string[]>(quote?.tags ?? []);
  const [tagDraft, setTagDraft] = useState("");
  const [items, setItems] = useState<Item[]>(() => (quote?.photos ?? []).map((p: PhotoDTO) => ({ kind: "existing", key: p.id, id: p.id })));
  const [removed, setRemoved] = useState<string[]>([]);
  const [dateHint, setDateHint] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [partial, setPartial] = useState("");

  const dateTouched = useRef(editing);
  const savedId = useRef<string | undefined>(quote?.id);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  // Dags dato sættes i browseren, så det er brugerens egen "i dag".
  useEffect(() => {
    if (!editing) setSaidAt((v) => v || todayLocal());
  }, [editing]);

  // Frigiv forhåndsvisninger, når formularen lukkes.
  useEffect(
    () => () => {
      for (const it of itemsRef.current) if (it.kind === "new") URL.revokeObjectURL(it.url);
    },
    [],
  );

  async function suggestDate(files: File[]) {
    if (dateTouched.current) return;
    try {
      const exifr = (await import("exifr")).default;
      for (const file of files) {
        const tags = await exifr.parse(file, { pick: ["DateTimeOriginal", "CreateDate"], reviveValues: false }).catch(() => null);
        const date = exifToDate(tags?.DateTimeOriginal) ?? exifToDate(tags?.CreateDate);
        if (date && !dateTouched.current) {
          if (date <= todayLocal()) {
            setSaidAt(date);
            setDateHint("Datoen er foreslået ud fra billedet.");
          }
          return;
        }
      }
    } catch {
      /* ingen EXIF – behold datoen */
    }
  }

  function addFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    const room = MAX_PHOTOS - items.length;
    const files = Array.from(list).slice(0, Math.max(room, 0));
    if (list.length > files.length) setError(`Der kan højst være ${MAX_PHOTOS} billeder på et citat.`);
    else setError("");
    if (files.length === 0) return;
    setItems((prev) => [
      ...prev,
      ...files.map((file): Item => ({ kind: "new", key: `ny-${++keyCounter}`, file, url: URL.createObjectURL(file) })),
    ]);
    void suggestDate(files);
  }

  function removeItem(item: Item) {
    if (item.kind === "existing") setRemoved((r) => [...r, item.id]);
    else URL.revokeObjectURL(item.url);
    setItems((prev) => prev.filter((i) => i.key !== item.key));
  }

  function move(index: number, delta: number) {
    setItems((prev) => {
      const next = [...prev];
      const [it] = next.splice(index, 1);
      next.splice(index + delta, 0, it);
      return next;
    });
  }

  async function uploadPending(id: string): Promise<number> {
    let failures = 0;
    const pending = itemsRef.current.filter((i) => i.kind === "new" && !i.id);
    for (const [n, item] of pending.entries()) {
      if (item.kind !== "new") continue;
      setBusy(pending.length > 1 ? `Uploader billede ${n + 1} af ${pending.length}…` : "Uploader billede…");
      try {
        const res = await apiFetch<{ photo: PhotoDTO }>(`/api/quotes/${id}/photos`, {
          method: "POST",
          body: item.file,
          headers: { "Content-Type": item.file.type || "application/octet-stream" },
        });
        setItems((prev) => prev.map((i) => (i.key === item.key ? { ...i, id: res.photo.id, failed: undefined } : i)));
        itemsRef.current = itemsRef.current.map((i) => (i.key === item.key ? { ...i, id: res.photo.id, failed: undefined } : i));
      } catch (err) {
        failures += 1;
        const failed = errorMessage(err);
        setItems((prev) => prev.map((i) => (i.key === item.key ? { ...i, failed } : i)));
        itemsRef.current = itemsRef.current.map((i) => (i.key === item.key ? { ...i, failed } : i));
      }
    }
    return failures;
  }

  async function save() {
    if (busy) return;
    setError("");
    setPartial("");
    const cleanText = text.trim();
    const allTagsNow = normalizeTags([...tags, tagDraft]);
    if (!cleanText && items.length === 0) {
      setError("Skriv et citat eller vedhæft mindst ét billede.");
      return;
    }
    if (!isValidDate(saidAt)) {
      setError("Vælg en gyldig dato.");
      return;
    }
    const fields = { text: cleanText, saidAt, context, tags: allTagsNow };
    const newCount = items.filter((i) => i.kind === "new" && !i.id).length;

    try {
      // 1) Citatet først – så går teksten aldrig tabt, selv om et billede fejler.
      setBusy("Gemmer…");
      let fieldsSaved = false;
      if (!savedId.current) {
        const res = await apiFetch<{ quote: QuoteDTO }>("/api/quotes", { method: "POST", json: { ...fields, photosPending: newCount } });
        savedId.current = res.quote.id;
        fieldsSaved = true;
      } else if (cleanText || items.some((i) => i.kind === "existing" || i.id)) {
        await apiFetch(`/api/quotes/${savedId.current}`, { method: "PATCH", json: fields });
        fieldsSaved = true;
      }
      const id = savedId.current;

      // 2) Slet fjernede billeder. Et citat uden tekst skal altid have mindst ét billede,
      //    så i det tilfælde venter det sidste med at blive slettet, til de nye er uploadet.
      const toDelete = [...removed];
      const keepsExisting = items.some((i) => i.kind === "existing");
      const deleteLast = !cleanText && !keepsExisting && toDelete.length > 0 ? toDelete.pop() : undefined;
      for (const photoId of toDelete) {
        await apiFetch(`/api/photos/${photoId}`, { method: "DELETE" });
        setRemoved((r) => r.filter((x) => x !== photoId));
      }

      // 3) Upload nye billeder ét ad gangen.
      const failures = await uploadPending(id);
      const uploaded = itemsRef.current.filter((i) => i.kind === "existing" || i.id);

      if (deleteLast && uploaded.length > 0) {
        await apiFetch(`/api/photos/${deleteLast}`, { method: "DELETE" });
        setRemoved((r) => r.filter((x) => x !== deleteLast));
      }
      // Et nyt forsøg på et citat uden tekst: felterne kan først gemmes, når der er et billede.
      if (!fieldsSaved && uploaded.length > 0) {
        await apiFetch(`/api/quotes/${id}`, { method: "PATCH", json: fields });
      }

      // 4) Rækkefølge.
      if (uploaded.length > 1) {
        await apiFetch(`/api/quotes/${id}/photos`, { method: "PUT", json: { order: uploaded.map((i) => i.id) } });
      }

      if (failures > 0) {
        setBusy("");
        if (!cleanText && uploaded.length === 0) {
          setError("Billederne kunne ikke uploades, så der er ikke gemt noget endnu. Prøv igen.");
        } else {
          setPartial(
            failures === 1
              ? "Citatet er gemt, men ét billede kunne ikke uploades."
              : `Citatet er gemt, men ${failures} billeder kunne ikke uploades.`,
          );
        }
        return;
      }
      onSaved(id);
    } catch (err) {
      setBusy("");
      setError(errorMessage(err));
    }
  }

  const age = isValidDate(saidAt) ? ageLabel(child.birthDate, saidAt) : "";
  const full = items.length >= MAX_PHOTOS;

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      noValidate
    >
      <div className="field">
        <label htmlFor="q-text" className="visually-hidden">
          Citat
        </label>
        <textarea
          id="q-text"
          className="textarea"
          placeholder={`Hvad sagde ${child.name}?`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoFocus={!editing}
          maxLength={5000}
          rows={4}
        />
      </div>

      <div className="field">
        <label htmlFor="q-date">Dato</label>
        <div className="date-row">
          <input
            id="q-date"
            className="input"
            type="date"
            required
            value={saidAt}
            onChange={(e) => {
              dateTouched.current = true;
              setDateHint("");
              setSaidAt(e.target.value);
            }}
          />
          {age && <span className="age">{age}</span>}
        </div>
        {dateHint && <span className="hint">{dateHint}</span>}
      </div>

      <div className="field">
        <label htmlFor="q-context">Kontekst (valgfri)</label>
        <input
          id="q-context"
          className="input"
          type="text"
          placeholder="fx i bilen på vej til bedste"
          value={context}
          onChange={(e) => setContext(e.target.value)}
          maxLength={200}
          enterKeyHint="done"
        />
      </div>

      <div className="field">
        <label htmlFor="q-tags">Tags (valgfri)</label>
        <TagInput id="q-tags" value={tags} onChange={setTags} draft={tagDraft} onDraftChange={setTagDraft} suggestions={allTags} emojis={emojis} />
      </div>

      <div className="field">
        <span className="label">Billeder (valgfri, op til {MAX_PHOTOS})</span>
        {items.length > 0 && (
          <div className="photo-grid">
            {items.map((item, i) => (
              <PhotoTile
                key={item.key}
                item={item}
                index={i}
                count={items.length}
                disabled={Boolean(busy)}
                onRemove={() => removeItem(item)}
                onMove={(d) => move(i, d)}
              />
            ))}
          </div>
        )}
        <div className="photo-actions">
          <label className="btn" aria-disabled={full} style={full ? { opacity: 0.5, pointerEvents: "none" } : undefined}>
            <CameraIcon />
            Tag billede
            <input
              className="visually-hidden"
              type="file"
              accept="image/*"
              capture="environment"
              data-testid="camera-input"
              disabled={full || Boolean(busy)}
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
          <label className="btn" aria-disabled={full} style={full ? { opacity: 0.5, pointerEvents: "none" } : undefined}>
            <ImageIcon />
            Vælg billeder
            <input
              className="visually-hidden"
              type="file"
              accept="image/*"
              multiple
              data-testid="photo-input"
              disabled={full || Boolean(busy)}
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {partial && (
        <div className="notice" role="alert">
          <p>{partial}</p>
          <div className="photo-actions" style={{ marginTop: 10 }}>
            <button type="submit" className="btn btn-primary">
              Prøv igen
            </button>
            <button type="button" className="btn" onClick={() => savedId.current && onSaved(savedId.current)}>
              Fortsæt uden
            </button>
          </div>
        </div>
      )}

      <div className="save-bar">
        <button type="button" className="btn" onClick={onCancel} disabled={Boolean(busy)}>
          Annullér
        </button>
        <button type="submit" className="btn btn-primary" disabled={Boolean(busy)}>
          {busy || "Gem"}
        </button>
      </div>
    </form>
  );
}

function PhotoTile({
  item,
  index,
  count,
  disabled,
  onRemove,
  onMove,
}: {
  item: Item;
  index: number;
  count: number;
  disabled: boolean;
  onRemove: () => void;
  onMove: (delta: number) => void;
}) {
  const [broken, setBroken] = useState(false);
  const src = item.kind === "existing" ? photoUrl(item.id, "thumb") : item.url;
  const failed = item.kind === "new" ? item.failed : undefined;
  return (
    <div className={`photo-tile${failed ? " failed" : ""}`} title={failed}>
      {broken ? (
        // Fx HEIC, som browseren ikke selv kan vise – det bliver konverteret på serveren.
        <div className="fallback">{item.kind === "new" ? item.file.name : "Billede"}</div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={`Billede ${index + 1}`} onError={() => setBroken(true)} />
      )}
      <button type="button" className="tile-btn remove" aria-label={`Fjern billede ${index + 1}`} onClick={onRemove} disabled={disabled}>
        <CloseIcon />
      </button>
      {count > 1 && (
        <>
          <button type="button" className="tile-btn left" aria-label={`Flyt billede ${index + 1} frem`} onClick={() => onMove(-1)} disabled={disabled || index === 0}>
            <BackIcon />
          </button>
          <button
            type="button"
            className="tile-btn right"
            aria-label={`Flyt billede ${index + 1} tilbage`}
            onClick={() => onMove(1)}
            disabled={disabled || index === count - 1}
          >
            <ForwardIcon />
          </button>
        </>
      )}
    </div>
  );
}
