import { integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organisations } from "./organisations";

/**
 * Per-card "have I chased this?" state for the Today screen. `card_key` is a
 * stable key such as "bike:<uuid>" or "driver:<uuid>". Sending is manual
 * (a WhatsApp link), so tapping Send stamps `last_sent_at`; snoozing hides
 * the card until `snoozed_until`.
 */
export const cardStates = pgTable(
  "card_states",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organisations.id),
    cardKey: text("card_key").notNull(),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    sendCount: integer("send_count").notNull().default(0),
    snoozedUntil: timestamp("snoozed_until", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("card_states_org_key_idx").on(t.orgId, t.cardKey)],
);

/**
 * Append-only record of who did what to the money and to accounts:
 * payments, voids, waives, write-offs, closures, handover edits. Never
 * updated or deleted.
 */
export const auditLog = pgTable("audit_log", {
  id: uuid("id").defaultRandom().primaryKey(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organisations.id),
  /** Supabase auth user id of whoever did it. */
  userId: uuid("user_id"),
  userEmail: text("user_email"),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: uuid("entity_id"),
  /** The driver the action concerns, when there is one — lets a driver page list its own history. */
  driverId: uuid("driver_id"),
  detail: jsonb("detail"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});
