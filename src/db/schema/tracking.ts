import { boolean, doublePrecision, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { bikes } from "./bikes";
import { organisations } from "./organisations";

/**
 * The last position the tracker reported for each bike (one row per bike,
 * overwritten on each sync). "Last seen" on the bike page, and the baseline for
 * spotting a bike that moved while its engine was off.
 */
export const bikePositions = pgTable("bike_positions", {
  bikeId: uuid("bike_id")
    .primaryKey()
    .references(() => bikes.id),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organisations.id),
  latitude: doublePrecision("latitude").notNull(),
  longitude: doublePrecision("longitude").notNull(),
  /** Reverse-geocoded address from the tracker, e.g. "Mitchells Plain". */
  description: text("description"),
  ignition: boolean("ignition"),
  speedKmh: integer("speed_kmh"),
  /** The odometer (km) at the last position, so the next sync can tell a ridden move from a carried one. */
  lastOdometerKm: integer("last_odometer_km"),
  /** When the tracker says the bike was there. */
  eventAt: timestamp("event_at", { withTimezone: true }).notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  /** Set when the bike moved a real distance with no matching odometer change (carried or towed, not ridden). */
  movedWithoutEngineAt: timestamp("moved_without_engine_at", { withTimezone: true }),
  movedWithoutEngineMeters: integer("moved_without_engine_meters"),
});

/**
 * A bike entering (and leaving) a Cartrack geofence, e.g. one of the no-go
 * zones. An append-only record kept as dated evidence. The driver is not stored: it
 * is read back from whoever held the bike at `entered_at`.
 */
export const geofenceVisits = pgTable(
  "geofence_visits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organisations.id),
    bikeId: uuid("bike_id")
      .notNull()
      .references(() => bikes.id),
    geofenceId: text("geofence_id").notNull(),
    geofenceName: text("geofence_name").notNull(),
    enteredAt: timestamp("entered_at", { withTimezone: true }).notNull(),
    exitedAt: timestamp("exited_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("geofence_visits_unique").on(t.bikeId, t.geofenceId, t.enteredAt)],
);
