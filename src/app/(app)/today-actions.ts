"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { assignments, bikes, cardStates, drivers } from "@/db/schema";
import { getCurrentOrg } from "@/lib/queries/org";
import { snoozeUntil, type SnoozeChoice } from "@/lib/snooze";

const KEY = /^(bike|driver):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/** Confirms the key points at something in this org, and finds the pay day tied to it. */
async function resolveCard(orgId: string, cardKey: string): Promise<{ ok: true; payDay: number | null } | { ok: false }> {
  const m = KEY.exec(cardKey);
  if (!m) return { ok: false };
  const [, kind, id] = m;
  if (kind === "bike") {
    const bike = await db.query.bikes.findFirst({ where: and(eq(bikes.id, id), eq(bikes.orgId, orgId)), columns: { id: true } });
    if (!bike) return { ok: false };
    const open = await db.query.assignments.findFirst({
      where: and(eq(assignments.bikeId, id), eq(assignments.orgId, orgId), isNull(assignments.endedAt)),
      columns: { rentDueWeekday: true },
    });
    return { ok: true, payDay: open?.rentDueWeekday ?? null };
  }
  const driver = await db.query.drivers.findFirst({ where: and(eq(drivers.id, id), eq(drivers.orgId, orgId)), columns: { id: true } });
  if (!driver) return { ok: false };
  const open = await db.query.assignments.findFirst({
    where: and(eq(assignments.driverId, id), eq(assignments.orgId, orgId), isNull(assignments.endedAt)),
    columns: { rentDueWeekday: true },
  });
  return { ok: true, payDay: open?.rentDueWeekday ?? null };
}

/** Called when "Send on WhatsApp" is tapped: remembers that this card was chased, and when. */
export async function markCardSent(cardKey: string): Promise<{ ok: boolean }> {
  const org = await getCurrentOrg();
  const card = await resolveCard(org.id, cardKey);
  if (!card.ok) return { ok: false };
  const now = new Date();
  await db
    .insert(cardStates)
    .values({ orgId: org.id, cardKey, lastSentAt: now, sendCount: 1 })
    .onConflictDoUpdate({
      target: [cardStates.orgId, cardStates.cardKey],
      set: { lastSentAt: now, sendCount: sql`${cardStates.sendCount} + 1`, updatedAt: now },
    });
  revalidatePath("/");
  return { ok: true };
}

export async function snoozeCard(cardKey: string, choice: SnoozeChoice): Promise<{ ok: boolean }> {
  if (choice !== "payday" && choice !== "3d" && choice !== "7d") return { ok: false };
  const org = await getCurrentOrg();
  const card = await resolveCard(org.id, cardKey);
  if (!card.ok) return { ok: false };
  const until = snoozeUntil(choice, new Date(), card.payDay);
  await db
    .insert(cardStates)
    .values({ orgId: org.id, cardKey, snoozedUntil: until })
    .onConflictDoUpdate({
      target: [cardStates.orgId, cardStates.cardKey],
      set: { snoozedUntil: until, updatedAt: new Date() },
    });
  revalidatePath("/");
  return { ok: true };
}

export async function unsnoozeCard(cardKey: string): Promise<{ ok: boolean }> {
  const org = await getCurrentOrg();
  const card = await resolveCard(org.id, cardKey);
  if (!card.ok) return { ok: false };
  await db
    .update(cardStates)
    .set({ snoozedUntil: null, updatedAt: new Date() })
    .where(and(eq(cardStates.orgId, org.id), eq(cardStates.cardKey, cardKey)));
  revalidatePath("/");
  return { ok: true };
}
