import { pgEnum } from "drizzle-orm/pg-core";

/**
 * Bike lifecycle status. `bike_status_history` records every transition —
 * this column is always the *current* value, never hand-edited without
 * also writing a history row (see src/lib/bikes/status.ts, Milestone 2).
 */
export const bikeStatusEnum = pgEnum("bike_status", [
  "unassigned",
  "active",
  "in_service",
  "off_road",
  "stolen",
  "written_off",
  "sold",
]);

export const handoverPhotoPhaseEnum = pgEnum("handover_photo_phase", [
  "handover",
  "return",
]);

/** The six required condition-photo angles for a handover/return (§7). */
export const handoverPhotoAngleEnum = pgEnum("handover_photo_angle", [
  "front",
  "rear",
  "left",
  "right",
  "odometer",
  "damage",
]);

export const odometerSourceEnum = pgEnum("odometer_source", [
  "cartrack",
  "manual",
  "service",
  "handover",
]);

export const paymentMethodEnum = pgEnum("payment_method", [
  "cash",
  "eft",
  "payshap",
  "capitec_pay",
  "instant_eft",
  "other",
]);

/** How the first (part) week is billed: pro rata from the handover day, or whole weeks from the first pay day. */
export const billingModeEnum = pgEnum("billing_mode", ["prorata", "whole_weeks"]);

/** A plain rental runs forever; rent-to-own has a total price and ends with the bike changing hands. */
export const agreementTypeEnum = pgEnum("agreement_type", ["rental", "rent_to_own"]);

/** What a payment is for. Deposits are money held, so they never count against the rent balance. */
export const paymentKindEnum = pgEnum("payment_kind", ["rent", "deposit"]);

export const reminderChannelEnum = pgEnum("reminder_channel", [
  "email",
  "in_app",
]);

/** One value per trigger row in §5's reminders table. */
export const reminderTemplateEnum = pgEnum("reminder_template", [
  "weekly_rent_summary",
  "service_warning",
  "service_due",
  "service_overdue",
  "licence_expiring",
  "bike_not_moved",
  "cartrack_sync_failed",
  "planned_service",
  "weekly_report",
]);
