"use client";

import { useActionState, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DriverPhotoField } from "./driver-photo-field";
import { PHONE_COUNTRIES, DEFAULT_PHONE_COUNTRY, normalizePhone } from "@/lib/phone";
import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";
import type { FormResult } from "@/app/(app)/fleet/actions";
import { submitKeepingValues } from "@/lib/form";

type DriverDefaults = {
  fullName?: string;
  phoneE164?: string;
  licenceNumber?: string | null;
  licenceExpiresOn?: string | null;
  notes?: string | null;
  photoUrl?: string | null;
};

export function DriverForm({
  action,
  defaults,
  submitLabel,
}: {
  action: (prev: FormResult | null, formData: FormData) => Promise<FormResult>;
  defaults?: DriverDefaults;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState<FormResult | null, FormData>(action, null);
  const fieldError = (name: string) =>
    state && !state.ok ? state.fieldErrors?.[name] : undefined;

  return (
    <form onSubmit={submitKeepingValues(formAction)} className="flex flex-col gap-6" noValidate>
      {state && !state.ok && !Object.keys(state.fieldErrors ?? {}).length ? (
        <p className="rounded-lg border border-danger/30 bg-danger-surface px-4 py-3 text-sm text-danger">
          {state.error}
        </p>
      ) : null}

      <DriverPhotoField existingPhotoUrl={defaults?.photoUrl} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Full name" error={fieldError("fullName")}>
          <Input
            name="fullName"
            defaultValue={defaults?.fullName}
            required
            disabled={pending}
            aria-invalid={!!fieldError("fullName")}
            placeholder="Sipho Ndlovu"
          />
        </Field>
        <Field label="Phone number" error={fieldError("phoneE164")}>
          <PhoneInput defaultValue={defaults?.phoneE164} pending={pending} invalid={!!fieldError("phoneE164")} />
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Licence number" error={fieldError("licenceNumber")} optional>
          <Input
            name="licenceNumber"
            defaultValue={defaults?.licenceNumber ?? undefined}
            disabled={pending}
            aria-invalid={!!fieldError("licenceNumber")}
          />
        </Field>
        <Field label="Licence expiry" error={fieldError("licenceExpiresOn")} optional>
          <Input
            name="licenceExpiresOn"
            type="date"
            defaultValue={defaults?.licenceExpiresOn ?? undefined}
            disabled={pending}
            aria-invalid={!!fieldError("licenceExpiresOn")}
          />
        </Field>
      </div>

      <Field label="Notes" error={fieldError("notes")} optional>
        <Textarea
          name="notes"
          defaultValue={defaults?.notes ?? undefined}
          disabled={pending}
          aria-invalid={!!fieldError("notes")}
          rows={3}
        />
      </Field>

      <div>
        <Button type="submit" disabled={pending} className="h-11">
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Saving…
            </>
          ) : (
            submitLabel
          )}
        </Button>
      </div>
    </form>
  );
}

function Field({
  label,
  error,
  optional,
  children,
}: {
  label: string;
  error?: string;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label>
        {label}
        {optional ? <span className="ml-1 font-normal text-text-muted">(optional)</span> : null}
      </Label>
      {children}
      {error ? <p className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

/**
 * Country + number. Typing 0821234567 under South Africa, or a full +265 number,
 * both work; the line underneath shows exactly what will be saved.
 */
function PhoneInput({
  defaultValue,
  pending,
  invalid,
}: {
  defaultValue?: string;
  pending: boolean;
  invalid: boolean;
}) {
  const initial = defaultValue ? parsePhoneNumberFromString(defaultValue) : undefined;
  const [country, setCountry] = useState<CountryCode>(initial?.country ?? DEFAULT_PHONE_COUNTRY);
  const [value, setValue] = useState(initial?.formatInternational() ?? defaultValue ?? "");

  const result = value.trim() ? normalizePhone(value, country) : null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <select
          name="phoneCountry"
          value={country}
          onChange={(e) => setCountry(e.target.value as CountryCode)}
          disabled={pending}
          aria-label="Country"
          className="h-10 w-28 shrink-0 rounded-lg border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {PHONE_COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} +{c.dial}
            </option>
          ))}
        </select>
        <Input
          name="phoneE164"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          required
          disabled={pending}
          aria-invalid={invalid}
          placeholder="082 123 4567"
        />
      </div>
      {result ? (
        result.ok ? (
          <p className="text-xs text-text-secondary">
            Will be saved as <strong>{result.international}</strong>
            {result.country ? ` (${regionNames.of(result.country)})` : ""}
          </p>
        ) : (
          <p className="text-xs text-warning">{result.error}</p>
        )
      ) : (
        <p className="text-xs text-text-secondary">
          Start with 0 for a local number, or type the full number with + for another country.
        </p>
      )}
    </div>
  );
}
