import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";

/** Countries offered in the phone field. A number typed with a leading + overrides the choice. */
export const PHONE_COUNTRIES: { code: CountryCode; dial: string }[] = [
  { code: "ZA", dial: "27" },
  { code: "MW", dial: "265" },
  { code: "ZW", dial: "263" },
  { code: "MZ", dial: "258" },
  { code: "BW", dial: "267" },
  { code: "NA", dial: "264" },
  { code: "LS", dial: "266" },
  { code: "SZ", dial: "268" },
  { code: "ZM", dial: "260" },
  { code: "TZ", dial: "255" },
  { code: "KE", dial: "254" },
  { code: "UG", dial: "256" },
  { code: "NG", dial: "234" },
  { code: "GH", dial: "233" },
  { code: "CD", dial: "243" },
  { code: "AO", dial: "244" },
  { code: "GB", dial: "44" },
  { code: "US", dial: "1" },
];

export const DEFAULT_PHONE_COUNTRY: CountryCode = "ZA";

export type PhoneResult =
  | { ok: true; e164: string; international: string; country: CountryCode | undefined }
  | { ok: false; error: string };

/**
 * Turns whatever a person types ("082 123 4567", "0821234567", "+27 82 123 4567",
 * "+265 990 42 09 53", "0027...") into E.164, or says why it can't. A leading 0 is
 * read as a local number in `defaultCountry`; a leading + or 00 uses that number's own country.
 */
export function normalizePhone(input: string, defaultCountry: CountryCode = DEFAULT_PHONE_COUNTRY): PhoneResult {
  const trimmed = input.trim();
  if (!trimmed) return { ok: false, error: "Phone number is required" };
  const parsed = parsePhoneNumberFromString(trimmed, defaultCountry);
  if (!parsed || !parsed.isValid()) {
    return {
      ok: false,
      error: "That doesn't look like a valid phone number. Check the digits and the country.",
    };
  }
  return { ok: true, e164: parsed.number, international: parsed.formatInternational(), country: parsed.country };
}

/** Stored E.164 -> "+27 82 123 4567" for display. Falls back to the raw value. */
export function formatPhone(e164: string): string {
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}

export function isCountryCode(value: unknown): value is CountryCode {
  return typeof value === "string" && PHONE_COUNTRIES.some((c) => c.code === value);
}
