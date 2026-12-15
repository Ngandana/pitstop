import { z } from "zod";

import { DEFAULT_PHONE_COUNTRY, isCountryCode, normalizePhone } from "@/lib/phone";

export const driverFormSchema = z
  .object({
  fullName: z.string().trim().min(1, "Full name is required").max(100),
  // Whatever was typed. Normalised to E.164 in the transform below.
  phoneE164: z.string().trim().min(1, "Phone number is required").max(40),
  phoneCountry: z.string().trim().optional(),
  licenceNumber: z
    .string()
    .trim()
    .max(30)
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
  licenceExpiresOn: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
  notes: z
    .string()
    .trim()
    .max(2000)
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
})
  .transform((data, ctx) => {
    const country = isCountryCode(data.phoneCountry) ? data.phoneCountry : DEFAULT_PHONE_COUNTRY;
    const phone = normalizePhone(data.phoneE164, country);
    if (!phone.ok) {
      ctx.addIssue({ code: "custom", path: ["phoneE164"], message: phone.error });
      return z.NEVER;
    }
    return { ...data, phoneE164: phone.e164 };
  });

export type DriverFormInput = z.infer<typeof driverFormSchema>;
