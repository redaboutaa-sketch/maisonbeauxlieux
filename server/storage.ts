import { db } from "./db";
import { eq, desc, and } from "drizzle-orm";
import {
  users, spaces, trainings, trainingSessions, bookings, contactMessages,
  type User, type InsertUser, type Space, type InsertSpace,
  type Training, type InsertTraining, type TrainingSession, type InsertTrainingSession,
  type Booking, type InsertBooking, type ContactMessage, type InsertContactMessage,
} from "@shared/schema";

export interface IStorage {
  getUser(id: number): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: number, data: Partial<Pick<User, "firstName" | "lastName" | "phone">>): Promise<User>;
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
  getBookingsByUserId(userId: number): Promise<Booking[]>;
  createBooking(booking: InsertBooking): Promise<Booking>;
  updateBookingStatus(id: number, status: string): Promise<void>;

  getContactMessages(): Promise<ContactMessage[]>;
  createContactMessage(message: InsertContactMessage): Promise<ContactMessage>;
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

  async updateUser(id: number, data: Partial<Pick<User, "firstName" | "lastName" | "phone">>) {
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

  async getContactMessages() {
    return db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt));
  }

  async createContactMessage(message: InsertContactMessage) {
    const [created] = await db.insert(contactMessages).values(message).returning();
    return created;
  }
}

export const storage = new DatabaseStorage();
