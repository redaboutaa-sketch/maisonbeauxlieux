import { db } from "./db";
import { users, spaces, trainings, trainingSessions, bookings } from "@shared/schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";

export async function seed() {
  const existingSpaces = await db.select().from(spaces);
  if (existingSpaces.length > 0) return;

  console.log("Seeding database...");

  const adminHash = await bcrypt.hash("Admin123!", 10);
  const clientHash = await bcrypt.hash("Client123!", 10);

  const [admin] = await db.insert(users).values({
    firstName: "Admin",
    lastName: "Nass",
    email: "admin@maisonnass.fr",
    password: adminHash,
    role: "admin",
    phone: "06 00 00 00 00",
  }).returning();

  const [client1] = await db.insert(users).values({
    firstName: "Sophie",
    lastName: "Martin",
    email: "sophie@example.com",
    password: clientHash,
    role: "client",
    phone: "06 11 22 33 44",
  }).returning();

  const [client2] = await db.insert(users).values({
    firstName: "Léa",
    lastName: "Dubois",
    email: "lea@example.com",
    password: clientHash,
    role: "client",
    phone: "06 55 66 77 88",
  }).returning();

  // Create spaces
  const [space1] = await db.insert(spaces).values({
    name: "Cabine Essentielle",
    slug: "cabine-essentielle",
    description: "Une cabine idéale pour les prestations ciblées et les rendez-vous individuels dans un cadre intime, propre et soigné.",
    surface: 9,
    capacity: "1 professionnelle + 1 cliente",
    hourlyPrice: "20.00",
    halfDayPrice: "65.00",
    dayPrice: "110.00",
    equipment: [
      "Table de soin",
      "Tabouret",
      "Point lumineux professionnel",
      "Rangements",
      "Miroir",
      "WiFi",
      "Espace d'accueil partagé",
    ],
    usageTypes: [
      "Soins visage",
      "Beauté du regard",
      "Blanchiment dentaire esthétique",
      "Consultations beauté",
    ],
    isActive: true,
  }).returning();

  const [space2] = await db.insert(spaces).values({
    name: "Studio Beauté",
    slug: "studio-beaute",
    description: "Un espace plus vaste pour les professionnelles recherchant davantage de confort, de rangement et de polyvalence dans leur pratique.",
    surface: 14,
    capacity: "2 personnes",
    hourlyPrice: "25.00",
    halfDayPrice: "80.00",
    dayPrice: "140.00",
    equipment: [
      "Mobilier professionnel",
      "Assise cliente",
      "Plan de travail",
      "Rangements",
      "Miroir",
      "Éclairage adapté",
      "WiFi",
    ],
    usageTypes: [
      "Onglerie",
      "Soins esthétiques",
      "Brow lift / Lash lift",
      "Maquillage",
    ],
    isActive: true,
  }).returning();

  const [space3] = await db.insert(spaces).values({
    name: "Salle Formation",
    slug: "salle-formation",
    description: "Une salle pensée pour les ateliers, initiations et formations professionnelles dans l'univers de la beauté et de l'esthétique.",
    surface: 24,
    capacity: "6 à 10 personnes",
    hourlyPrice: "45.00",
    halfDayPrice: "140.00",
    dayPrice: "240.00",
    equipment: [
      "Tables",
      "Chaises",
      "Écran ou support de projection",
      "Espace de démonstration",
      "WiFi",
      "Rangements",
    ],
    usageTypes: [
      "Formation onglerie",
      "Formation blanchiment dentaire",
      "Atelier technique",
      "Démonstration produits",
    ],
    isActive: true,
  }).returning();

  // Create trainings
  const [t1] = await db.insert(trainings).values({
    title: "Initiation au blanchiment dentaire esthétique",
    slug: "blanchiment-dentaire",
    description: "Apprenez les bases théoriques et pratiques d'une prestation de blanchiment dentaire esthétique dans un cadre structuré, professionnel et encadré.",
    duration: "1 journée",
    audience: "Débutantes ou professionnelles en diversification",
    program: [
      "Principes de la prestation",
      "Matériel et hygiène",
      "Déroulé d'une séance",
      "Posture professionnelle",
      "Démonstration pratique",
    ],
    price: "290.00",
    isActive: true,
  }).returning();

  const [t2] = await db.insert(trainings).values({
    title: "Soin visage signature",
    slug: "soin-visage",
    description: "Une formation conçue pour maîtriser un protocole de soin visage structuré, valorisant et facilement intégrable à votre activité.",
    duration: "2 jours",
    audience: "Professionnelles de l'esthétique",
    program: [
      "Analyse de peau",
      "Protocole de soin complet",
      "Techniques de massage facial",
      "Sélection des produits adaptés",
      "Mise en pratique sur modèle",
    ],
    price: "490.00",
    isActive: true,
  }).returning();

  const [t3] = await db.insert(trainings).values({
    title: "Techniques essentielles en onglerie",
    slug: "onglerie",
    description: "Développez les bases techniques indispensables pour proposer une prestation ongulaire de qualité dans un cadre professionnel.",
    duration: "2 jours",
    audience: "Débutantes / perfectionnement",
    program: [
      "Préparation de l'ongle",
      "Pose de gel",
      "Pose de vernis semi-permanent",
      "Techniques de décoration",
      "Hygiène et entretien du matériel",
    ],
    price: "520.00",
    isActive: true,
  }).returning();

  const [t4] = await db.insert(trainings).values({
    title: "Beauté du regard : bases professionnelles",
    slug: "beaute-du-regard",
    description: "Initiez-vous aux prestations incontournables de la beauté du regard avec une approche pratique et orientée clientèle.",
    duration: "1 journée",
    audience: "Professionnelles souhaitant élargir leur carte de services",
    program: [
      "Teinture de cils et sourcils",
      "Restructuration des sourcils",
      "Rehaussement de cils",
      "Conseils de mise en valeur du regard",
    ],
    price: "320.00",
    isActive: true,
  }).returning();

  // Create training sessions
  const futureDate1 = new Date();
  futureDate1.setDate(futureDate1.getDate() + 14);
  const futureDate2 = new Date();
  futureDate2.setDate(futureDate2.getDate() + 30);
  const futureDate3 = new Date();
  futureDate3.setDate(futureDate3.getDate() + 45);
  const futureDate4 = new Date();
  futureDate4.setDate(futureDate4.getDate() + 60);

  await db.insert(trainingSessions).values([
    { trainingId: t1.id, startDate: futureDate1, endDate: futureDate1, capacity: 8, remainingSeats: 5, status: "open" },
    { trainingId: t2.id, startDate: futureDate2, endDate: new Date(futureDate2.getTime() + 86400000), capacity: 6, remainingSeats: 3, status: "open" },
    { trainingId: t3.id, startDate: futureDate3, endDate: new Date(futureDate3.getTime() + 86400000), capacity: 6, remainingSeats: 6, status: "open" },
    { trainingId: t4.id, startDate: futureDate4, endDate: futureDate4, capacity: 8, remainingSeats: 7, status: "open" },
  ]);

  // Create demo bookings
  const bookingDate1 = new Date();
  bookingDate1.setDate(bookingDate1.getDate() + 3);
  const bookingDate2 = new Date();
  bookingDate2.setDate(bookingDate2.getDate() + 7);

  await db.insert(bookings).values([
    {
      userId: client1.id,
      spaceId: space1.id,
      bookingType: "half_day",
      date: bookingDate1,
      startTime: "09:00",
      endTime: "13:00",
      amount: "65.00",
      status: "confirmed",
      paymentStatus: "paid",
    },
    {
      userId: client2.id,
      spaceId: space2.id,
      bookingType: "full_day",
      date: bookingDate2,
      startTime: "09:00",
      endTime: "19:00",
      amount: "140.00",
      status: "pending",
      paymentStatus: "pending",
    },
  ]);

  console.log("Database seeded successfully!");
}
