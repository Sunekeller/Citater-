import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("user", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull(),
  // Ugentlig påmindelse (lavt prioriteret funktion) – slået fra som standard.
  notifyWeekly: integer("notify_weekly", { mode: "boolean" }).notNull().default(false),
  lastNotifiedAt: text("last_notified_at"),
  createdAt: text("created_at").notNull(),
});

export const children = sqliteTable("child", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  birthDate: text("birth_date").notNull(), // YYYY-MM-DD
});

export const quotes = sqliteTable(
  "quote",
  {
    id: text("id").primaryKey(),
    childId: text("child_id")
      .notNull()
      .references(() => children.id),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    text: text("text").notNull().default(""),
    saidAt: text("said_at").notNull(), // YYYY-MM-DD
    context: text("context"),
    tags: text("tags", { mode: "json" }).$type<string[]>().notNull().default([]),
    isFavorite: integer("is_favorite", { mode: "boolean" }).notNull().default(false),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    // Afledt felt: text + context + tags i små bogstaver, så søgning virker med æøå.
    searchText: text("search_text").notNull().default(""),
  },
  (t) => [index("quote_said_at_idx").on(t.saidAt), index("quote_deleted_at_idx").on(t.deletedAt)],
);

export const photos = sqliteTable(
  "photo",
  {
    id: text("id").primaryKey(),
    quoteId: text("quote_id")
      .notNull()
      .references(() => quotes.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    originalPath: text("original_path").notNull(),
    thumbPath: text("thumb_path").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    takenAt: text("taken_at"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("photo_quote_idx").on(t.quoteId)],
);

/** Valgfrit ikon/emoji pr. tag. */
export const tagIcons = sqliteTable("tag_icon", {
  tag: text("tag").primaryKey(),
  emoji: text("emoji").notNull(),
});

export type UserRow = typeof users.$inferSelect;
export type ChildRow = typeof children.$inferSelect;
export type QuoteRow = typeof quotes.$inferSelect;
export type PhotoRow = typeof photos.$inferSelect;
