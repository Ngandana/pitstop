import { z } from "zod";

export const DOCUMENT_KINDS = [
  { value: "id", label: "ID or passport", hasExpiry: true },
  { value: "address", label: "Proof of address", hasExpiry: false },
  { value: "licence", label: "Driver's licence", hasExpiry: true },
  { value: "selfie", label: "Photo holding their documents", hasExpiry: false },
] as const;

export type DocumentKind = (typeof DOCUMENT_KINDS)[number]["value"];

export const MAX_DOCUMENT_BYTES = 3_500_000; // under the 4 MB request limit, with room for the form

export const uploadDocumentSchema = z.object({
  driverId: z.string().uuid(),
  kind: z.enum(["id", "address", "licence", "selfie"]),
  expiresOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date")
    .optional()
    .or(z.literal("").transform(() => undefined)),
});
