import { z } from "zod";

export const PAYMENT_METHODS = [
  "cash",
  "eft",
  "payshap",
  "capitec_pay",
  "instant_eft",
  "other",
] as const;

export const recordPaymentSchema = z.object({
  driverId: z.string().uuid(),
  assignmentId: z.string().uuid(),
  amountRands: z.coerce.number().positive("Amount must be more than R0"),
  method: z.enum(PAYMENT_METHODS),
  reference: z
    .string()
    .trim()
    .max(100)
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
  paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  /** Rent counts against the balance; a deposit is tracked on its own. */
  kind: z.enum(["rent", "deposit"]).default("rent"),
  /** When less than the balance is paid: leave the rest owing, or write it off as agreed. */
  shortfall: z.enum(["owing", "writeoff"]).default("owing"),
});

export const pastPaymentsSchema = z.object({
  driverId: z.string().uuid(),
  assignmentId: z.string().uuid(),
  rows: z
    .array(
      z.object({
        paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Every payment needs a date"),
        amountRands: z.coerce.number().positive("Every payment needs an amount"),
        method: z.enum(PAYMENT_METHODS),
      }),
    )
    .min(1, "Add at least one payment")
    .max(60, "Add up to 60 payments at a time"),
});

export const settleBalanceSchema = z.object({
  reason: z.string().trim().min(1, "A reason is required").max(500),
});

export const waiveRentChargeSchema = z.object({
  chargeId: z.string().uuid(),
  waivedRands: z.coerce.number().nonnegative(),
  waiveReason: z.string().trim().min(1, "A reason is required").max(500),
});

export const voidPaymentSchema = z.object({
  paymentId: z.string().uuid(),
  voidReason: z.string().trim().min(1, "A reason is required").max(500),
});
