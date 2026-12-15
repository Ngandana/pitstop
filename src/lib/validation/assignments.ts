import { z } from "zod";
import { PAYMENT_METHODS } from "./money";

/** A blank box means "not given", not zero. */
const optionalRands = z.union([
  z.literal("").transform(() => undefined),
  z.coerce.number().nonnegative("Can't be negative"),
]).optional();

export const assignmentFormSchema = z.object({
  bikeId: z.string().uuid("Choose a bike"),
  driverId: z.string().uuid("Choose a driver"),
  /** The day the driver actually got the bike (SAST) — may be in the past. */
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the handover date"),
  weeklyRentRands: z.coerce.number().positive("Weekly rent must be more than R0"),
  depositRands: z.coerce.number().nonnegative().default(0),
  /** What the owner and driver agreed for the first (part) week. Blank = use the calculated amount. */
  firstRentRands: optionalRands,
  /** Deposit actually received at handover, if any. */
  depositReceivedRands: optionalRands,
  depositMethod: z.enum(PAYMENT_METHODS).default("cash"),
  startOdometerKm: z.coerce.number().int().nonnegative().max(500_000),
  rentDueWeekday: z.coerce.number().int().min(0).max(6).default(3),
  notes: z
    .string()
    .trim()
    .max(2000)
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
});

export type AssignmentFormInput = z.infer<typeof assignmentFormSchema>;

export const HANDOVER_PHOTO_ANGLES = [
  "front",
  "rear",
  "left",
  "right",
  "odometer",
  "damage",
] as const;

export const endAssignmentSchema = z.object({
  assignmentId: z.string().uuid(),
  endOdometerKm: z.coerce.number().int().nonnegative().max(500_000),
  endReason: z.string().trim().min(1, "A reason is required").max(500),
  /** The day the bike actually came back (SAST). Blank = today. */
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date")
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

export type EndAssignmentInput = z.infer<typeof endAssignmentSchema>;
