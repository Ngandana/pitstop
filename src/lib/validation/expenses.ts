import { z } from "zod";

export const EXPENSE_CATEGORIES = [
  "Tracker subscription (Cartrack)",
  "Tyres",
  "Repairs",
  "Delivery box",
  "Insurance",
  "Licence and registration",
  "Accessories",
  "Other",
] as const;

export const expenseSchema = z.object({
  /** Empty = a cost for the whole fleet, not one bike. */
  bikeId: z.union([z.literal("").transform(() => undefined), z.string().uuid()]).optional(),
  category: z.string().trim().min(1, "Choose or type a category").max(80),
  amountRands: z.coerce.number().positive("Amount must be more than R0"),
  incurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date"),
  note: z.string().trim().max(300).optional().or(z.literal("").transform(() => undefined)),
});

export const voidExpenseSchema = z.object({
  expenseId: z.string().uuid(),
  reason: z.string().trim().min(1, "A reason is required").max(300),
});
