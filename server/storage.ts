import { db } from "./db";
import { eq, desc, and, isNull } from "drizzle-orm";
import {
  users, spaces, trainings, trainingSessions, bookings, contactMessages, documents, passwordResetTokens, signatures,
  type User, type InsertUser, type Space, type InsertSpace,
  type Training, type InsertTraining, type TrainingSession, type InsertTrainingSession,
  type Booking, type InsertBooking, type ContactMessage, type InsertContactMessage,
  type Document, type InsertDocument, type Signature,
} from "@shared/schema";

export interface IStorage {
  getUser(id: number): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: number, data: Partial<Pick<User, "firstName" | "lastName" | "phone" | "password">>): Promise<User>;
  getAllUsers(): Promise<User[]>;

  getSpaces(): Promise<Space[]>;
  getSpaceBySlug(slug: string): Promise<Space | undefined>;
  getSpaceById(id: number): Promise<Space | undefined>;
  createSpace(space: InsertSpace): Promise<Space>;

  getTrainings(): Promise<Training[]>;
  getTrainingBySlug(slug: string): Promise<Training | undefined>;
  getTrainingById(id: number): Promise<Training | undefined>;
  createTraining(training: InsertTraining): Promise<Training>;

  getTrainingSessions(): Promise<TrainingSession[]>;
  getSessionsByTrainingId(trainingId: number): Promise<TrainingSession[]>;
  createTrainingSession(session: InsertTrainingSession): Promise<TrainingSession>;
  updateSessionSeats(id: number, remainingSeats: number): Promise<void>;

  getBookings(): Promise<Booking[]>;
  getBookingById(id: number): Promise<Booking | undefined>;
  getBookingsByUserId(userId: number): Promise<Booking[]>;
  createBooking(booking: InsertBooking): Promise<Booking>;
  updateBookingStatus(id: number, status: string): Promise<void>;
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

  createPasswordResetToken(userId: number, token: string, expiresAt: Date): Promise<void>;
  getPasswordResetToken(token: string): Promise<{ id: number; userId: number; expiresAt: Date; usedAt: Date | null } | undefined>;
  markPasswordResetTokenUsed(id: number): Promise<void>;
  invalidatePreviousResetTokens(userId: number): Promise<void>;

  getDocumentsByUserId(userId: number): Promise<Omit<Document, "fileData">[]>;
  getDocumentById(id: number): Promise<Document | undefined>;
  getAllDocumentsWithUsers(): Promise<(Omit<Document, "fileData"> & { user: Pick<User, "firstName" | "lastName" | "email"> })[]>;
  createDocument(doc: InsertDocument): Promise<Document>;
  deleteDocument(id: number): Promise<void>;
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
    return db.select().from(users).orderBy(desc(users.createdAt));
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

  async createPasswordResetToken(userId: number, token: string, expiresAt: Date) {
    await db.insert(passwordResetTokens).values({ userId, token, expiresAt });
  }

  async getPasswordResetToken(token: string) {
    const [row] = await db.select({
      id: passwordResetTokens.id, userId: passwordResetTokens.userId,
      expiresAt: passwordResetTokens.expiresAt, usedAt: passwordResetTokens.usedAt,
    }).from(passwordResetTokens).where(eq(passwordResetTokens.token, token));
    return row;
  }

  async markPasswordResetTokenUsed(id: number) {
    await db.update(passwordResetTokens).set({ usedAt: new Date() }).where(eq(passwordResetTokens.id, id));
  }

  async invalidatePreviousResetTokens(userId: number) {
    await db.update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(and(eq(passwordResetTokens.userId, userId), isNull(passwordResetTokens.usedAt)));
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
}

export const storage = new DatabaseStorage();
