import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLog } from "@/db/schema";

export type ActivityRow = {
  id: string;
  at: Date;
  action: string;
  userEmail: string | null;
  detail: Record<string, unknown> | null;
};

/** Who did what to a driver's money or account, newest first. */
export async function getDriverActivity(orgId: string, driverId: string, limit = 30): Promise<ActivityRow[]> {
  const rows = await db
    .select({ id: auditLog.id, at: auditLog.at, action: auditLog.action, userEmail: auditLog.userEmail, detail: auditLog.detail })
    .from(auditLog)
    .where(and(eq(auditLog.orgId, orgId), eq(auditLog.driverId, driverId)))
    .orderBy(desc(auditLog.at))
    .limit(limit);
  return rows.map((r) => ({ ...r, detail: (r.detail as Record<string, unknown> | null) ?? null }));
}
