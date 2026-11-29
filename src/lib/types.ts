/** Typer, der deles mellem server og klient. */
export type PhotoDTO = {
  id: string;
  width: number;
  height: number;
  sortOrder: number;
  takenAt: string | null;
};

export type QuoteDTO = {
  id: string;
  text: string;
  saidAt: string;
  context: string | null;
  tags: string[];
  isFavorite: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: { id: string; name: string };
  photos: PhotoDTO[];
};

export type ChildDTO = { id: string; name: string; birthDate: string };

export type TagInfo = { tag: string; count: number; emoji: string | null };

export type EmojiMap = Record<string, string>;

export function photoUrl(id: string, size: "thumb" | "full" = "full"): string {
  return size === "thumb" ? `/api/photos/${id}?s=thumb` : `/api/photos/${id}`;
}
