import "server-only";
import { db } from "@/db";
import { auditLog } from "@/db/schema";
import { getCurrentMember } from "@/lib/queries/org";

type Executor = Pick<typeof db, "insert">;

export type AuditEntry = {
  orgId: string;
  action: string;
  entity: string;
  entityId?: string | null;
  driverId?: string | null;
  detail?: Record<string, unknown>;
};

/**
 * Writes one row to the append-only audit log, stamped with the signed-in
 * person. Pass a transaction as `executor` so the log row commits (or rolls
 * back) together with the change it describes.
 */
export async function recordAudit(entry: AuditEntry, executor: Executor = db) {
  let who: { id: string | null; email: string | null } = { id: null, email: null };
  try {
    who = await getCurrentMember();
  } catch {
    // cron / system actions have no signed-in person
  }
  await executor.insert(auditLog).values({
    orgId: entry.orgId,
    userId: who.id,
    userEmail: who.email,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId ?? null,
    driverId: entry.driverId ?? null,
    detail: entry.detail ?? null,
  });
}
