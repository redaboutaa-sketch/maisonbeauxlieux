import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, boolean, timestamp, decimal, jsonb, json, pgEnum, index, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const roleEnum = pgEnum("role", ["admin", "client"]);
export const sessionsStore = pgTable("session", {
  sid: varchar("sid").primaryKey(),
  sess: json("sess").notNull(),
  expire: timestamp("expire", { precision: 6 }).notNull(),
}, t => [index("IDX_session_expire").on(t.expire)]);
export const bookingStatusEnum = pgEnum("booking_status", ["pending", "confirmed", "cancelled", "refunded"]);
export const paymentStatusEnum = pgEnum("payment_status", ["pending", "paid", "failed", "refunded"]);
export const sessionStatusEnum = pgEnum("session_status", ["open", "closed", "full", "cancelled"]);

// bookingType is now plain text to support: half_day, full_day, training, forfait_10h, forfait_30h, forfait_60h, forfait_90h
export const FORFAIT_TYPES = ["forfait_10h", "forfait_30h", "forfait_60h", "forfait_90h"] as const;
export type ForfaitType = typeof FORFAIT_TYPES[number];
export const FORFAIT_HOURS: Record<ForfaitType, number> = {
  forfait_10h: 10, forfait_30h: 30, forfait_60h: 60, forfait_90h: 90,
};
export function isForfait(t: string): t is ForfaitType {
  return FORFAIT_TYPES.includes(t as ForfaitType);
}

export const users = pgTable("users", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  email: text("email").notNull().unique(),
  password: text("password").notNull(),
  role: roleEnum("role").notNull().default("client"),
  phone: text("phone"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const spaces = pgTable("spaces", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description").notNull(),
  surface: integer("surface").notNull(),
  capacity: text("capacity").notNull(),
  hourlyPrice: decimal("hourly_price", { precision: 10, scale: 2 }).notNull(),
  halfDayPrice: decimal("half_day_price", { precision: 10, scale: 2 }).notNull(),
  dayPrice: decimal("day_price", { precision: 10, scale: 2 }).notNull(),
  price10h: decimal("price_10h", { precision: 10, scale: 2 }),
  price30h: decimal("price_30h", { precision: 10, scale: 2 }),
  price60h: decimal("price_60h", { precision: 10, scale: 2 }),
  price90h: decimal("price_90h", { precision: 10, scale: 2 }),
  equipment: text("equipment").array().notNull(),
  usageTypes: text("usage_types").array().notNull(),
  imageUrl: text("image_url"),
  /** Texte alternatif propre à la photo de l'espace (facultatif ; à défaut, texte construit avec le nom de l'espace). */
  imageAlt: text("image_alt"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const trainings = pgTable("trainings", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description").notNull(),
  duration: text("duration").notNull(),
  audience: text("audience").notNull(),
  program: text("program").array(),
  price: decimal("price", { precision: 10, scale: 2 }).notNull(),
  cpfPrice: decimal("cpf_price", { precision: 10, scale: 2 }),
  priceOptions: jsonb("price_options").$type<{ label: string; price: string }[]>().notNull().default([]),
  kitIncluded: boolean("kit_included").notNull().default(false),
  imageUrl: text("image_url"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const appContentUpdates = pgTable("app_content_updates", {
  id: text("id").primaryKey(),
  appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
});

export const trainingSessions = pgTable("training_sessions", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  trainingId: integer("training_id").notNull(),
  startDate: timestamp("start_date").notNull(),
  endDate: timestamp("end_date").notNull(),
  capacity: integer("capacity").notNull(),
  remainingSeats: integer("remaining_seats").notNull(),
  status: sessionStatusEnum("status").notNull().default("open"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const bookings = pgTable("bookings", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull(),
  spaceId: integer("space_id"),
  trainingSessionId: integer("training_session_id"),
  bookingType: text("booking_type").notNull(),
  date: timestamp("date"),
  startTime: text("start_time"),
  endTime: text("end_time"),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  status: bookingStatusEnum("status").notNull().default("pending"),
  paymentStatus: paymentStatusEnum("payment_status").notNull().default("pending"),
  stripePaymentIntentId: text("stripe_payment_intent_id"),
  stripeSessionId: text("stripe_session_id"),
  paymentType: text("payment_type"),
  depositAmount: decimal("deposit_amount", { precision: 10, scale: 2 }),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const forfaitSlots = pgTable("forfait_slots", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  bookingId: integer("booking_id").notNull(),
  spaceId: integer("space_id").notNull(),
  date: text("date").notNull(),
  startTime: text("start_time").notNull(),
  endTime: text("end_time").notNull(),
  hours: integer("hours").notNull(),
  status: text("status").notNull().default("confirmed"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const contactMessages = pgTable("contact_messages", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone"),
  subject: text("subject"),
  message: text("message").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const signatures = pgTable("signatures", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().unique(),
  denomination: text("denomination").notNull(),
  statutJuridique: text("statut_juridique").notNull(),
  siret: text("siret").notNull(),
  adressePro: text("adresse_pro").notNull(),
  signatoryName: text("signatory_name").notNull(),
  contractSignedAt: timestamp("contract_signed_at").notNull(),
  rulesSignedAt: timestamp("rules_signed_at").notNull(),
  ipAddress: text("ip_address"),
});

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull(),
  token: text("token").notNull().unique("password_reset_tokens_token_key"),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const documents = pgTable("documents", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull(),
  originalName: text("original_name").notNull(),
  fileSize: integer("file_size").notNull(),
  mimeType: text("mime_type").notNull(),
  fileData: text("file_data").notNull(),
  label: text("label").notNull().default("Autre"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const siteContent = pgTable("site_content", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  section: text("section").notNull(),
  key: text("key").notNull(),
  value: text("value").notNull().default(""),
  label: text("label").notNull().default(""),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, t => [uniqueIndex("site_content_section_key").on(t.section, t.key)]);

export type SiteContent = typeof siteContent.$inferSelect;

export const insertForfaitSlotSchema = createInsertSchema(forfaitSlots).omit({ createdAt: true });

export const insertUserSchema = createInsertSchema(users).omit({ createdAt: true });
export const insertSpaceSchema = createInsertSchema(spaces).omit({ createdAt: true });
export const insertTrainingSchema = createInsertSchema(trainings, {
  priceOptions: z.array(z.object({ label: z.string(), price: z.string() })).optional(),
}).omit({ createdAt: true });
export const insertTrainingSessionSchema = createInsertSchema(trainingSessions).omit({ createdAt: true });
export const insertBookingSchema = createInsertSchema(bookings).omit({ createdAt: true });
export const insertContactMessageSchema = createInsertSchema(contactMessages).omit({ createdAt: true });
export const insertDocumentSchema = createInsertSchema(documents).omit({ createdAt: true });

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export const registerSchema = z.object({
  firstName: z.string().min(2),
  lastName: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  phone: z.string().optional(),
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type Space = typeof spaces.$inferSelect;
export type InsertSpace = z.infer<typeof insertSpaceSchema>;
export type Training = typeof trainings.$inferSelect;
export type InsertTraining = z.infer<typeof insertTrainingSchema>;
export type TrainingSession = typeof trainingSessions.$inferSelect;
export type InsertTrainingSession = z.infer<typeof insertTrainingSessionSchema>;
export type Booking = typeof bookings.$inferSelect;
export type InsertBooking = z.infer<typeof insertBookingSchema>;
export type ContactMessage = typeof contactMessages.$inferSelect;
export type InsertContactMessage = z.infer<typeof insertContactMessageSchema>;
export type Document = typeof documents.$inferSelect;
export type InsertDocument = z.infer<typeof insertDocumentSchema>;
export type Signature = typeof signatures.$inferSelect;
export type ForfaitSlot = typeof forfaitSlots.$inferSelect;
export type InsertForfaitSlot = z.infer<typeof insertForfaitSlotSchema>;

export * from "./support-db";
export * from "./agenda-db";
export * from "./review-db";
export * from "./planning-db";
export * from "./credit-db";
export * from "./coworking-db";
export * from "./media-db";
export * from "./tarif-db";
export * from "./payment-db";
export * from "./seo-db";
export * from "./geo-db";
export * from "./google-db";
export * from "./modeles-db";
export * from "./commercial-db";
export * from "./elearning-db";
