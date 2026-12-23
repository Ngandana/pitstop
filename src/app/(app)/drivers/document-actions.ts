"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { driverDocuments, drivers } from "@/db/schema";
import { getCurrentOrg } from "@/lib/queries/org";
import { uploadDriverDocument } from "@/lib/storage";
import { recordAudit } from "@/lib/audit";
import { MAX_DOCUMENT_BYTES, uploadDocumentSchema } from "@/lib/validation/documents";
import type { FormResult } from "@/app/(app)/fleet/actions";

const TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export async function uploadDocument(_prev: FormResult | null, formData: FormData): Promise<FormResult> {
  const parsed = uploadDocumentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const d = parsed.data;

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a photo or PDF to upload." };
  const extension = TYPES[file.type];
  if (!extension) return { ok: false, error: "Upload a photo (JPG, PNG, WebP) or a PDF." };
  if (file.size > MAX_DOCUMENT_BYTES) return { ok: false, error: "That file is too big. Keep it under 3.5 MB (a photo is compressed for you; a PDF must be small)." };

  const org = await getCurrentOrg();
  const driver = await db.query.drivers.findFirst({
    where: and(eq(drivers.id, d.driverId), eq(drivers.orgId, org.id)),
    columns: { id: true, licenceExpiresOn: true },
  });
  if (!driver) return { ok: false, error: "Driver not found." };

  const documentId = crypto.randomUUID();
  let storageKey: string;
  try {
    storageKey = await uploadDriverDocument({ driverId: d.driverId, documentId, file, contentType: file.type, extension });
  } catch {
    return { ok: false, error: "Upload failed. Check your connection and try again." };
  }

  try {
    await db.transaction(async (tx) => {
      await tx.insert(driverDocuments).values({
        id: documentId, orgId: org.id, driverId: d.driverId, kind: d.kind, storageKey,
        fileName: file.name.slice(0, 120), contentType: file.type, expiresOn: d.expiresOn ?? null,
      });
      // The licence expiry on the driver is what drives Today's reminder, so keep it in step.
      if (d.kind === "licence" && d.expiresOn) {
        await tx.update(drivers).set({ licenceExpiresOn: d.expiresOn, updatedAt: new Date() }).where(and(eq(drivers.id, d.driverId), eq(drivers.orgId, org.id)));
      }
      await recordAudit({ orgId: org.id, action: "document.added", entity: "driver_document", entityId: documentId, driverId: d.driverId, detail: { kind: d.kind, expiresOn: d.expiresOn ?? null } }, tx);
    });
  } catch {
    return { ok: false, error: "Couldn't save. Try again." };
  }

  revalidatePath(`/drivers/${d.driverId}`);
  revalidatePath("/drivers");
  revalidatePath("/");
  return { ok: true };
}

/** Hides a document that was uploaded by mistake or replaced. The file itself is kept. */
export async function removeDocument(documentId: string): Promise<FormResult> {
  const org = await getCurrentOrg();
  const doc = await db.query.driverDocuments.findFirst({
    where: and(eq(driverDocuments.id, documentId), eq(driverDocuments.orgId, org.id)),
  });
  if (!doc) return { ok: false, error: "Document not found." };
  await db.transaction(async (tx) => {
    await tx.update(driverDocuments).set({ voidedAt: new Date() }).where(and(eq(driverDocuments.id, doc.id), eq(driverDocuments.orgId, org.id)));
    await recordAudit({ orgId: org.id, action: "document.removed", entity: "driver_document", entityId: doc.id, driverId: doc.driverId, detail: { kind: doc.kind } }, tx);
  });
  revalidatePath(`/drivers/${doc.driverId}`);
  return { ok: true };
}
