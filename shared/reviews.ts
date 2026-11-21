import { z } from "zod";

export const reviewToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const reviewKind = z.enum(["training", "rental"]);
export const reviewStatuses = z.enum(["pending", "internal", "published", "hidden", "withdrawn"]);
export const reviewReasons = {
  policy: "Conforme aux règles de publication",
  irrelevant: "Sans rapport avec l’expérience",
  privacy: "Présence de coordonnées ou de données personnelles",
  unlawful: "Propos illicites ou injurieux",
  spam: "Spam, publicité ou doublon",
  withdrawal: "Retrait demandé par la personne",
} as const;

export const reviewForm = z.object({
  token: reviewToken,
  note: z.number().int().min(1).max(5),
  comment: z.string().trim().min(3).max(2000),
  displayName: z.string().trim().min(1).max(70),
  profession: z.string().trim().max(100),
  consent: z.boolean(),
}).strict();

export const reviewModeration = z.object({
  action: z.enum(["publish", "hide", "withdraw"]),
  reason: z.enum(["policy", "irrelevant", "privacy", "unlawful", "spam", "withdrawal"]),
  note: z.string().trim().max(500).optional(),
  version: z.number().int().min(0),
}).strict();

export const reviewScope = z.object({
  kind: reviewKind.optional(),
  item: z.coerce.number().int().min(1).max(2147483647).optional(),
  page: z.coerce.number().int().min(0).max(10_000).default(0),
  excerpt: z.literal("1").optional(),
}).strict().refine(scope => !scope.item || scope.kind, { message: "Un type d’expérience est nécessaire." });

export type ReviewKind = z.infer<typeof reviewKind>;
export type ReviewStatus = z.infer<typeof reviewStatuses>;
export type ReviewDecision = z.infer<typeof reviewModeration>;
export type ReviewContext = { kind: ReviewKind; title: string; experienceDate: string };
export type PublicReview = ReviewContext & {
  id: string;
  note: number;
  comment: string;
  displayName: string;
  profession: string;
  publishedAt: string;
};
export type PublicReviews = { rows: PublicReview[]; count: number; average: number | null };
export type ReviewAdminRow = ReviewContext & {
  id: string;
  reference: string;
  note: number;
  comment: string;
  displayName: string;
  profession: string;
  consent: boolean;
  createdAt: string;
  status: ReviewStatus;
  version: number;
};
export type ReviewAuditEvent = {
  id: number;
  createdAt: string;
  from: ReviewStatus;
  to: ReviewStatus;
  reason: keyof typeof reviewReasons;
  note: string | null;
  actorId: number;
};

export const reviewApiKey = (kind?: ReviewKind, item?: number, page = 0, excerpt = false) => {
  const params = new URLSearchParams({ ...(kind ? { kind } : {}), ...(item ? { item: String(item) } : {}),
    ...(page ? { page: String(page) } : {}), ...(excerpt ? { excerpt: "1" } : {}) });
  return `/api/avis${params.size ? `?${params}` : ""}`;
};

export function reviewPageLocation(search: URLSearchParams) {
  const parsed = reviewKind.safeParse(search.get("type"));
  const requested = Number(search.get("page"));
  return { kind: parsed.success ? parsed.data : undefined,
    page: Number.isInteger(requested) && requested >= 1 && requested <= 10_001 ? requested - 1 : 0 };
}

export function reviewDate(at: string) {
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" }).format(new Date(at));
}
