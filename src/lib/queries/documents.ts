import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { driverDocuments } from "@/db/schema";
import { getDriverDocumentUrls } from "@/lib/storage";

export type DriverDocumentRow = {
  id: string;
  kind: string;
  fileName: string | null;
  contentType: string | null;
  expiresOn: string | null;
  createdAt: Date;
  url: string | null;
};

export async function getDriverDocuments(orgId: string, driverId: string): Promise<DriverDocumentRow[]> {
  const rows = await db
    .select()
    .from(driverDocuments)
    .where(and(eq(driverDocuments.orgId, orgId), eq(driverDocuments.driverId, driverId), isNull(driverDocuments.voidedAt)))
    .orderBy(desc(driverDocuments.createdAt));
  let urls = new Map<string, string | null>();
  try {
    urls = await getDriverDocumentUrls(rows.map((r) => r.storageKey));
  } catch {
    // Storage not reachable: still list the documents, just without links.
  }
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    fileName: r.fileName,
    contentType: r.contentType,
    expiresOn: r.expiresOn,
    createdAt: r.createdAt,
    url: urls.get(r.storageKey) ?? null,
  }));
}
