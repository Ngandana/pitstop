import { bigint, date, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { bikes } from "./bikes";
import { drivers } from "./drivers";
import { organisations } from "./organisations";

/**
 * Money going out that isn't a service: the tracker subscription, tyres,
 * repairs, the delivery box, insurance. `bike_id` is null for fleet-wide
 * costs. Append-only; a mistake is voided with a reason, never edited.
 */
export const expenses = pgTable("expenses", {
  id: uuid("id").defaultRandom().primaryKey(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organisations.id),
  bikeId: uuid("bike_id").references(() => bikes.id),
  category: text("category").notNull(),
  amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
  incurredOn: date("incurred_on").notNull(),
  note: text("note"),
  voidedAt: timestamp("voided_at", { withTimezone: true }),
  voidReason: text("void_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Vetting documents per driver: ID or passport, proof of address, licence,
 * photo of the driver holding their documents. Files live in the private
 * "driver-docs" bucket and are read back through short-lived signed URLs.
 */
export const driverDocuments = pgTable("driver_documents", {
  id: uuid("id").defaultRandom().primaryKey(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organisations.id),
  driverId: uuid("driver_id")
    .notNull()
    .references(() => drivers.id),
  kind: text("kind").notNull(),
  storageKey: text("storage_key").notNull(),
  fileName: text("file_name"),
  contentType: text("content_type"),
  /** When the document stops being valid (licence, passport, proof of address). */
  expiresOn: date("expires_on"),
  voidedAt: timestamp("voided_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
