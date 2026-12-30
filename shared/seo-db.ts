import { sql } from "drizzle-orm";
import { boolean, customType, date, doublePrecision, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { trainings, users } from "./schema";

// Visibilité et référencement (administration) · tables additives, vides au départ. Aucune donnée existante n'est modifiée :
// une page sans ligne garde les textes du code, une formation sans fiche complémentaire garde l'affichage du catalogue.
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

export const seoPages = pgTable("seo_pages", {
  path: text("path").primaryKey(),
  title: text("title").notNull().default(""),
  description: text("description").notNull().default(""),
  intro: text("intro").notNull().default(""),
  indexable: boolean("indexable").notNull().default(true),
  keywords: text("keywords").array().notNull().default(sql`'{}'::text[]`),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const seoRedirects = pgTable("seo_redirects", {
  id: uuid("id").primaryKey(),
  fromPath: text("from_path").notNull(),
  toPath: text("to_path").notNull(),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [uniqueIndex("seo_redirects_from").on(t.fromPath)]);

export const seoArticles = pgTable("seo_articles", {
  id: uuid("id").primaryKey(),
  slug: text("slug").notNull(),
  title: text("title").notNull(),
  excerpt: text("excerpt").notNull().default(""),
  body: text("body").notNull().default(""),
  seoTitle: text("seo_title").notNull().default(""),
  imageUrl: text("image_url").notNull().default(""),
  imageAlt: text("image_alt").notNull().default(""),
  status: text("status").$type<"draft" | "published">().notNull().default("draft"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [uniqueIndex("seo_articles_slug").on(t.slug)]);

/** Informations pédagogiques validées, absentes du catalogue. Visibles du public seulement si « published ». */
export const seoTrainingDetails = pgTable("seo_training_details", {
  trainingId: integer("training_id").primaryKey().references(() => trainings.id),
  heading: text("heading").notNull().default(""),
  objectives: text("objectives").notNull().default(""),
  prerequisites: text("prerequisites").notNull().default(""),
  methods: text("methods").notNull().default(""),
  evaluation: text("evaluation").notNull().default(""),
  access: text("access").notNull().default(""),
  accessibility: text("accessibility").notNull().default(""),
  faq: jsonb("faq").$type<{ question: string; answer: string }[]>().notNull().default([]),
  /** Ajouts du 30/12/2026 (0001_materiel_formatrice.sql) ; null = non renseigné. */
  materials: text("materials"),
  trainer: text("trainer"),
  programFileId: uuid("program_file_id"),
  published: boolean("published").notNull().default(false),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const seoFiles = pgTable("seo_files", {
  id: uuid("id").primaryKey(),
  trainingId: integer("training_id").notNull().references(() => trainings.id),
  name: text("name").notNull(),
  bytes: bytea("bytes").notNull(),
  size: integer("size").notNull(),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Un relevé Search Console (API ou export importé) : période exacte et origine toujours conservées. */
export const seoImports = pgTable("seo_imports", {
  id: uuid("id").primaryKey(),
  source: text("source").$type<"api" | "import">().notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  fileName: text("file_name").notNull().default(""),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("seo_imports_period").on(t.startDate, t.endDate)]);

export const seoMetrics = pgTable("seo_metrics", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  importId: uuid("import_id").notNull().references(() => seoImports.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"date" | "query" | "page" | "device">().notNull(),
  key: text("key").notNull(),
  clicks: integer("clicks").notNull(),
  impressions: integer("impressions").notNull(),
  position: doublePrecision("position"),
}, t => [index("seo_metrics_import").on(t.importId, t.kind)]);

export const seoGoals = pgTable("seo_goals", {
  month: text("month").primaryKey(),
  clicks: integer("clicks").notNull(),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
