import { db } from "./db";
import { eq, desc, and, gt, isNull, sql, gte, lte, ne, or } from "drizzle-orm";
import {
  users, spaces, trainings, trainingSessions, bookings, contactMessages, documents, passwordResetTokens, signatures, forfaitSlots, siteContent,
  type User, type InsertUser, type Space, type InsertSpace,
  type Training, type InsertTraining, type TrainingSession, type InsertTrainingSession,
  type Booking, type InsertBooking, type ContactMessage, type InsertContactMessage,
  type Document, type InsertDocument, type Signature, type SiteContent,
  type ForfaitSlot, type InsertForfaitSlot,
  FORFAIT_HOURS, isForfait, creditUses,
} from "@shared/schema";
import { forfaitBalances, type Validity } from "./planning/balance";

export interface IStorage {
  getUser(id: number): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: number, data: Partial<Pick<User, "firstName" | "lastName" | "phone" | "password">>): Promise<User>;
  getAllUsers(): Promise<Omit<User, "password">[]>;

  getSpaces(): Promise<Space[]>;
  getSpaceBySlug(slug: string): Promise<Space | undefined>;
  getSpaceById(id: number): Promise<Space | undefined>;
  createSpace(space: InsertSpace): Promise<Space>;
  updateSpace(id: number, data: Partial<Omit<Space, "id" | "createdAt" | "slug">>): Promise<Space>;

  getTrainings(): Promise<Training[]>;
  getTrainingBySlug(slug: string): Promise<Training | undefined>;
  getTrainingById(id: number): Promise<Training | undefined>;
  createTraining(training: InsertTraining): Promise<Training>;
  updateTraining(id: number, data: Partial<Omit<Training, "id" | "createdAt" | "slug">>): Promise<Training>;

  getTrainingSessions(): Promise<TrainingSession[]>;
  getSessionsByTrainingId(trainingId: number): Promise<TrainingSession[]>;
  createTrainingSession(session: InsertTrainingSession): Promise<TrainingSession>;
  updateSessionSeats(id: number, remainingSeats: number): Promise<void>;

  getBookings(): Promise<Booking[]>;
  getBookingById(id: number): Promise<Booking | undefined>;
  getBookingsByUserId(userId: number): Promise<Booking[]>;
  createBooking(booking: InsertBooking): Promise<Booking>;
  updateBookingStatus(id: number, status: string): Promise<void>;
  cancelOwnedBooking(id: number, userId: number): Promise<boolean>;
  updateBookingPayment(id: number, data: {
    paymentStatus?: string;
    status?: string;
    paymentType?: string | null;
    depositAmount?: string | null;
    stripePaymentIntentId?: string | null;
    stripeSessionId?: string | null;
  }): Promise<void>;

  getContactMessages(): Promise<ContactMessage[]>;
  createContactMessage(message: InsertContactMessage): Promise<ContactMessage>;

  getUserSignature(userId: number): Promise<Signature | undefined>;
  createSignature(data: Omit<Signature, "id">): Promise<Signature>;
  getAllSignatures(): Promise<(Signature & { user: Pick<User, "firstName" | "lastName" | "email"> })[]>;

  issuePasswordReset(userId: number, digest: string, expiresAt: Date): Promise<void>;
  consumePasswordReset(digest: string, password: string): Promise<boolean>;

  getDocumentsByUserId(userId: number): Promise<Omit<Document, "fileData">[]>;
  getDocumentById(id: number): Promise<Document | undefined>;
  getAllDocumentsWithUsers(): Promise<(Omit<Document, "fileData"> & { user: Pick<User, "firstName" | "lastName" | "email"> })[]>;
  createDocument(doc: InsertDocument): Promise<Document>;
  deleteDocument(id: number): Promise<void>;

  // Forfait slots
  getUserForfaits(userId: number): Promise<(Booking & { space?: Space; usedHours: number; remainingHours: number; usedMinutes: number; remainingMinutes: number;
    availableMinutes: number; validity: Validity; uses: { threadId: string; minutes: number; startsAt: string; status: string; space: string | null }[]; slots: ForfaitSlot[] })[]>;
  getForfaitSlots(bookingId: number): Promise<ForfaitSlot[]>;
  checkSlotOverlap(spaceId: number, date: string, startTime: string, endTime: string, excludeSlotId?: number): Promise<boolean>;
  createForfaitSlot(data: InsertForfaitSlot): Promise<ForfaitSlot>;
  cancelForfaitSlot(id: number, userId: number): Promise<void>;
  getAdminPlanning(weekStart: string, weekEnd: string): Promise<{
    regularBookings: (Booking & { user?: Pick<User, "firstName" | "lastName" | "email">; space?: Space })[];
    forfaitSlots: (ForfaitSlot & { booking: Booking; user: Pick<User, "firstName" | "lastName" | "email">; space: Space })[];
  }>;
  getAllForfaitSlotsAdmin(): Promise<(ForfaitSlot & { booking: Booking; user: Pick<User, "firstName" | "lastName" | "email">; space: Space })[]>;

  getSiteContent(): Promise<SiteContent[]>;
  upsertSiteContent(section: string, key: string, value: string, label: string): Promise<SiteContent>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: number) {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByEmail(email: string) {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user;
  }

  async createUser(user: InsertUser) {
    const [created] = await db.insert(users).values(user).returning();
    return created;
  }

  async updateUser(id: number, data: Partial<Pick<User, "firstName" | "lastName" | "phone" | "password">>) {
    const [updated] = await db.update(users).set(data).where(eq(users.id, id)).returning();
    return updated;
  }

  async getAllUsers() {
    return db.select({
      id: users.id, firstName: users.firstName, lastName: users.lastName,
      email: users.email, phone: users.phone, role: users.role, createdAt: users.createdAt,
    }).from(users).orderBy(desc(users.createdAt));
  }

  async getSpaces() {
    return db.select().from(spaces).where(eq(spaces.isActive, true));
  }

  async getSpaceBySlug(slug: string) {
    const [space] = await db.select().from(spaces).where(eq(spaces.slug, slug));
    return space;
  }

  async getSpaceById(id: number) {
    const [space] = await db.select().from(spaces).where(eq(spaces.id, id));
    return space;
  }

  async createSpace(space: InsertSpace) {
    const [created] = await db.insert(spaces).values(space).returning();
    return created;
  }

  async updateSpace(id: number, data: Partial<Omit<Space, "id" | "createdAt" | "slug">>) {
    const [updated] = await db.update(spaces).set(data as any).where(eq(spaces.id, id)).returning();
    return updated;
  }

  async getTrainings() {
    return db.select().from(trainings).where(eq(trainings.isActive, true));
  }

  async getTrainingBySlug(slug: string) {
    const [training] = await db.select().from(trainings).where(eq(trainings.slug, slug));
    return training;
  }

  async getTrainingById(id: number) {
    const [training] = await db.select().from(trainings).where(eq(trainings.id, id));
    return training;
  }

  async createTraining(training: InsertTraining) {
    const [created] = await db.insert(trainings).values(training).returning();
    return created;
  }

  async updateTraining(id: number, data: Partial<Omit<Training, "id" | "createdAt" | "slug">>) {
    const [updated] = await db.update(trainings).set(data as any).where(eq(trainings.id, id)).returning();
    return updated;
  }

  async getTrainingSessions() {
    return db.select().from(trainingSessions).orderBy(desc(trainingSessions.startDate));
  }

  async getSessionsByTrainingId(trainingId: number) {
    return db.select().from(trainingSessions).where(eq(trainingSessions.trainingId, trainingId));
  }

  async createTrainingSession(session: InsertTrainingSession) {
    const [created] = await db.insert(trainingSessions).values(session).returning();
    return created;
  }

  async updateSessionSeats(id: number, remainingSeats: number) {
    await db.update(trainingSessions).set({ remainingSeats }).where(eq(trainingSessions.id, id));
  }

  async getBookings() {
    return db.select().from(bookings).orderBy(desc(bookings.createdAt));
  }

  async getBookingById(id: number) {
    const [booking] = await db.select().from(bookings).where(eq(bookings.id, id));
    return booking;
  }

  async getBookingsByUserId(userId: number) {
    return db.select().from(bookings).where(eq(bookings.userId, userId)).orderBy(desc(bookings.createdAt));
  }

  async createBooking(booking: InsertBooking) {
    const [created] = await db.insert(bookings).values(booking).returning();
    return created;
  }

  async updateBookingStatus(id: number, status: string) {
    await db.update(bookings).set({ status: status as any }).where(eq(bookings.id, id));
  }

  async cancelOwnedBooking(id: number, userId: number) {
    const rows = await db.update(bookings).set({ status: "cancelled" })
      .where(and(eq(bookings.id, id), eq(bookings.userId, userId), ne(bookings.status, "refunded")))
      .returning({ id: bookings.id });
    return rows.length > 0;
  }

  async updateBookingPayment(id: number, data: {
    paymentStatus?: string;
    status?: string;
    paymentType?: string | null;
    depositAmount?: string | null;
    stripePaymentIntentId?: string | null;
    stripeSessionId?: string | null;
  }) {
    const updateData: any = {};
    if (data.paymentStatus !== undefined) updateData.paymentStatus = data.paymentStatus;
    if (data.status !== undefined) updateData.status = data.status;
    if (data.paymentType !== undefined) updateData.paymentType = data.paymentType;
    if (data.depositAmount !== undefined) updateData.depositAmount = data.depositAmount;
    if (data.stripePaymentIntentId !== undefined) updateData.stripePaymentIntentId = data.stripePaymentIntentId;
    if (data.stripeSessionId !== undefined) updateData.stripeSessionId = data.stripeSessionId;
    if (Object.keys(updateData).length > 0) {
      await db.update(bookings).set(updateData).where(eq(bookings.id, id));
    }
  }

  async getContactMessages() {
    return db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt));
  }

  async createContactMessage(message: InsertContactMessage) {
    const [created] = await db.insert(contactMessages).values(message).returning();
    return created;
  }

  async getUserSignature(userId: number) {
    const [row] = await db.select().from(signatures).where(eq(signatures.userId, userId));
    return row;
  }

  async createSignature(data: Omit<Signature, "id">) {
    const [created] = await db.insert(signatures).values(data).returning();
    return created;
  }

  async getAllSignatures() {
    return db.select({
      id: signatures.id, userId: signatures.userId,
      denomination: signatures.denomination, statutJuridique: signatures.statutJuridique,
      siret: signatures.siret, adressePro: signatures.adressePro,
      signatoryName: signatures.signatoryName,
      contractSignedAt: signatures.contractSignedAt, rulesSignedAt: signatures.rulesSignedAt,
      ipAddress: signatures.ipAddress,
      user: { firstName: users.firstName, lastName: users.lastName, email: users.email },
    }).from(signatures).innerJoin(users, eq(signatures.userId, users.id)).orderBy(desc(signatures.contractSignedAt));
  }

  async issuePasswordReset(userId: number, token: string, expiresAt: Date) {
    await db.transaction(async tx => {
      await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
      await tx.update(passwordResetTokens).set({ usedAt: new Date() })
        .where(and(eq(passwordResetTokens.userId, userId), isNull(passwordResetTokens.usedAt)));
      await tx.insert(passwordResetTokens).values({ userId, token, expiresAt });
    });
  }

  async consumePasswordReset(token: string, password: string) {
    return db.transaction(async tx => {
      const [candidate] = await tx.select({ userId: passwordResetTokens.userId }).from(passwordResetTokens)
        .where(and(eq(passwordResetTokens.token, token), isNull(passwordResetTokens.usedAt), gt(passwordResetTokens.expiresAt, new Date())));
      if (!candidate) return false;
      await tx.select({ id: users.id }).from(users).where(eq(users.id, candidate.userId)).for("update");
      const [claimed] = await tx.update(passwordResetTokens).set({ usedAt: new Date() })
        .where(and(eq(passwordResetTokens.token, token), isNull(passwordResetTokens.usedAt), gt(passwordResetTokens.expiresAt, new Date())))
        .returning({ id: passwordResetTokens.id });
      if (!claimed) return false;
      await tx.update(users).set({ password }).where(eq(users.id, candidate.userId));
      await tx.execute(sql`delete from "session" where sess->>'userId' = ${String(candidate.userId)}`);
      return true;
    });
  }

  async getDocumentsByUserId(userId: number) {
    const rows = await db
      .select({ id: documents.id, userId: documents.userId, originalName: documents.originalName, fileSize: documents.fileSize, mimeType: documents.mimeType, label: documents.label, createdAt: documents.createdAt })
      .from(documents)
      .where(eq(documents.userId, userId))
      .orderBy(desc(documents.createdAt));
    return rows;
  }

  async getDocumentById(id: number) {
    const [doc] = await db.select().from(documents).where(eq(documents.id, id));
    return doc;
  }

  async getAllDocumentsWithUsers() {
    const rows = await db
      .select({
        id: documents.id, userId: documents.userId, originalName: documents.originalName,
        fileSize: documents.fileSize, mimeType: documents.mimeType, label: documents.label, createdAt: documents.createdAt,
        user: { firstName: users.firstName, lastName: users.lastName, email: users.email },
      })
      .from(documents)
      .innerJoin(users, eq(documents.userId, users.id))
      .orderBy(desc(documents.createdAt));
    return rows;
  }

  async createDocument(doc: InsertDocument) {
    const [created] = await db.insert(documents).values(doc).returning();
    return created;
  }

  async deleteDocument(id: number) {
    await db.delete(documents).where(eq(documents.id, id));
  }

  // ——— Forfait slots ———

  async getUserForfaits(userId: number) {
    const userBookings = await db.select().from(bookings)
      .where(and(eq(bookings.userId, userId)))
      .orderBy(desc(bookings.createdAt));

    const forfaitBookings = userBookings.filter(b => isForfait(b.bookingType));
    const result = [];

    for (const booking of forfaitBookings) {
      const space = booking.spaceId ? await this.getSpaceById(booking.spaceId) : undefined;
      const slots = await db.select().from(forfaitSlots)
        .where(and(eq(forfaitSlots.bookingId, booking.id), eq(forfaitSlots.status, "confirmed")))
        .orderBy(forfaitSlots.date, forfaitSlots.startTime);
      // Solde : source unique (anciens créneaux confirmés + réservations du planning rattachées), en minutes.
      const balance = (await forfaitBalances(db, [booking.id])).get(booking.id)!;
      const uses = await db.select({ threadId: creditUses.threadId, minutes: creditUses.minutes, startsAt: creditUses.startsAt, status: creditUses.status, space: spaces.name })
        .from(creditUses).leftJoin(spaces, eq(spaces.id, creditUses.spaceId)).where(eq(creditUses.bookingId, booking.id)).orderBy(creditUses.startsAt);
      result.push({ ...booking, space, usedHours: balance.usedMinutes / 60, remainingHours: balance.remainingMinutes / 60,
        usedMinutes: balance.usedMinutes, remainingMinutes: balance.remainingMinutes, availableMinutes: balance.availableMinutes, validity: balance.validity,
        uses: uses.map(u => ({ ...u, startsAt: u.startsAt.toISOString() })), slots });
    }
    return result;
  }

  async getForfaitSlots(bookingId: number) {
    return db.select().from(forfaitSlots)
      .where(eq(forfaitSlots.bookingId, bookingId))
      .orderBy(forfaitSlots.date, forfaitSlots.startTime);
  }

  async checkSlotOverlap(spaceId: number, date: string, startTime: string, endTime: string, excludeSlotId?: number): Promise<boolean> {
    const existing = await db.select().from(forfaitSlots)
      .where(and(
        eq(forfaitSlots.spaceId, spaceId),
        eq(forfaitSlots.date, date),
        eq(forfaitSlots.status, "confirmed"),
      ));

    for (const slot of existing) {
      if (excludeSlotId && slot.id === excludeSlotId) continue;
      // Check overlap: two intervals overlap if start1 < end2 && start2 < end1
      if (startTime < slot.endTime && endTime > slot.startTime) return true;
    }
    return false;
  }

  async createForfaitSlot(data: InsertForfaitSlot) {
    const [created] = await db.insert(forfaitSlots).values(data).returning();
    return created;
  }

  async cancelForfaitSlot(id: number, userId: number) {
    // Verify the slot belongs to a booking owned by this user
    const [slot] = await db.select().from(forfaitSlots).where(eq(forfaitSlots.id, id));
    if (!slot) throw new Error("Créneau introuvable");
    const [booking] = await db.select().from(bookings).where(and(eq(bookings.id, slot.bookingId), eq(bookings.userId, userId)));
    if (!booking) throw new Error("Non autorisé");
    await db.update(forfaitSlots).set({ status: "cancelled" }).where(eq(forfaitSlots.id, id));
  }

  async getAdminPlanning(weekStart: string, weekEnd: string) {
    // Regular space bookings with date in range
    const regularBookings = await db.select({
      id: bookings.id, userId: bookings.userId, spaceId: bookings.spaceId,
      trainingSessionId: bookings.trainingSessionId, bookingType: bookings.bookingType,
      date: bookings.date, startTime: bookings.startTime, endTime: bookings.endTime,
      amount: bookings.amount, status: bookings.status, paymentStatus: bookings.paymentStatus,
      stripePaymentIntentId: bookings.stripePaymentIntentId, stripeSessionId: bookings.stripeSessionId,
      paymentType: bookings.paymentType, depositAmount: bookings.depositAmount,
      notes: bookings.notes, createdAt: bookings.createdAt,
      user: { firstName: users.firstName, lastName: users.lastName, email: users.email },
      space: spaces,
    }).from(bookings)
      .leftJoin(users, eq(bookings.userId, users.id))
      .leftJoin(spaces, eq(bookings.spaceId, spaces.id))
      .where(and(
        eq(bookings.status, "confirmed"),
      ));

    const forfaitSlotRows = await db.select({
      id: forfaitSlots.id, bookingId: forfaitSlots.bookingId, spaceId: forfaitSlots.spaceId,
      date: forfaitSlots.date, startTime: forfaitSlots.startTime, endTime: forfaitSlots.endTime,
      hours: forfaitSlots.hours, status: forfaitSlots.status, notes: forfaitSlots.notes,
      createdAt: forfaitSlots.createdAt,
      booking: bookings,
      user: { firstName: users.firstName, lastName: users.lastName, email: users.email },
      space: spaces,
    }).from(forfaitSlots)
      .innerJoin(bookings, eq(forfaitSlots.bookingId, bookings.id))
      .innerJoin(users, eq(bookings.userId, users.id))
      .innerJoin(spaces, eq(forfaitSlots.spaceId, spaces.id))
      .where(and(
        eq(forfaitSlots.status, "confirmed"),
        gte(forfaitSlots.date, weekStart),
        lte(forfaitSlots.date, weekEnd),
      ));

    return { regularBookings: regularBookings as any[], forfaitSlots: forfaitSlotRows as any[] };
  }

  async getAllForfaitSlotsAdmin() {
    return db.select({
      id: forfaitSlots.id, bookingId: forfaitSlots.bookingId, spaceId: forfaitSlots.spaceId,
      date: forfaitSlots.date, startTime: forfaitSlots.startTime, endTime: forfaitSlots.endTime,
      hours: forfaitSlots.hours, status: forfaitSlots.status, notes: forfaitSlots.notes,
      createdAt: forfaitSlots.createdAt,
      booking: bookings,
      user: { firstName: users.firstName, lastName: users.lastName, email: users.email },
      space: spaces,
    }).from(forfaitSlots)
      .innerJoin(bookings, eq(forfaitSlots.bookingId, bookings.id))
      .innerJoin(users, eq(bookings.userId, users.id))
      .innerJoin(spaces, eq(forfaitSlots.spaceId, spaces.id))
      .where(eq(forfaitSlots.status, "confirmed"))
      .orderBy(forfaitSlots.date, forfaitSlots.startTime);
  }

  async getSiteContent() {
    return db.select().from(siteContent).orderBy(siteContent.section, siteContent.key);
  }

  async upsertSiteContent(section: string, key: string, value: string, label: string): Promise<SiteContent> {
    const existing = await db.select().from(siteContent)
      .where(and(eq(siteContent.section, section), eq(siteContent.key, key)));
    if (existing.length > 0) {
      const [result] = await db.update(siteContent)
        .set({ value, label, updatedAt: sql`NOW()` })
        .where(and(eq(siteContent.section, section), eq(siteContent.key, key)))
        .returning();
      return result;
    }
    const [result] = await db.insert(siteContent).values({ section, key, value, label }).returning();
    return result;
  }
}

export const storage = new DatabaseStorage();
