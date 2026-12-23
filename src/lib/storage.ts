import "server-only";
import { createClient } from "@supabase/supabase-js";

const HANDOVER_BUCKET = "handover-photos";
const PAYMENT_PROOF_BUCKET = "payment-proofs";
const DRIVER_PHOTO_BUCKET = "driver-photos";
const DRIVER_DOCS_BUCKET = "driver-docs";

/**
 * Admin client, service-role key — never imported from client code
 * (the `server-only` import above throws a build error if it is).
 * Storage writes/signed-url generation both need elevated access since
 * the bucket is private.
 */
function storageAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase URL/service role key not configured.");
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function uploadHandoverPhoto(params: {
  assignmentId: string;
  phase: "handover" | "return";
  angle: string;
  file: Blob;
  contentType: string;
}): Promise<string> {
  const key = `${params.assignmentId}/${params.phase}/${params.angle}.jpg`;
  const { error } = await storageAdmin()
    .storage.from(HANDOVER_BUCKET)
    .upload(key, params.file, { contentType: params.contentType, upsert: true });
  if (error) {
    throw new Error(`Photo upload failed (${params.angle}): ${error.message}`);
  }
  return key;
}

/** Signed URL, short-lived — the bucket is private (§ handover photos can show a driver's face). */
export async function getHandoverPhotoUrl(storageKey: string, expiresInSeconds = 300) {
  const { data, error } = await storageAdmin()
    .storage.from(HANDOVER_BUCKET)
    .createSignedUrl(storageKey, expiresInSeconds);
  if (error || !data) return null;
  return data.signedUrl;
}

export async function uploadPaymentProof(params: {
  paymentId: string;
  file: Blob;
  contentType: string;
}): Promise<string> {
  const key = `${params.paymentId}.jpg`;
  const { error } = await storageAdmin()
    .storage.from(PAYMENT_PROOF_BUCKET)
    .upload(key, params.file, { contentType: params.contentType, upsert: true });
  if (error) {
    throw new Error(`Proof upload failed: ${error.message}`);
  }
  return key;
}

/** Signed URL, short-lived — a proof-of-payment screenshot can carry a driver's phone number, banking app UI, etc. */
export async function getPaymentProofUrl(storageKey: string, expiresInSeconds = 300) {
  const { data, error } = await storageAdmin()
    .storage.from(PAYMENT_PROOF_BUCKET)
    .createSignedUrl(storageKey, expiresInSeconds);
  if (error || !data) return null;
  return data.signedUrl;
}

/**
 * Keyed by driverId alone (one photo per driver, `upsert: true`) rather
 * than a UUID per upload — unlike handover photos there's no "history" to
 * keep here, a new photo just replaces the old one.
 */
export async function uploadDriverPhoto(params: {
  driverId: string;
  file: Blob;
  contentType: string;
}): Promise<string> {
  const key = `${params.driverId}.jpg`;
  const { error } = await storageAdmin()
    .storage.from(DRIVER_PHOTO_BUCKET)
    .upload(key, params.file, { contentType: params.contentType, upsert: true });
  if (error) {
    throw new Error(`Driver photo upload failed: ${error.message}`);
  }
  return key;
}

/** Signed URL, short-lived — the bucket is private (a driver's face, on its own). */
export async function getDriverPhotoUrl(storageKey: string, expiresInSeconds = 300) {
  const { data, error } = await storageAdmin()
    .storage.from(DRIVER_PHOTO_BUCKET)
    .createSignedUrl(storageKey, expiresInSeconds);
  if (error || !data) return null;
  return data.signedUrl;
}

/** Creates the private documents bucket the first time it is needed (no manual setup step). */
async function ensureDocsBucket() {
  const admin = storageAdmin();
  const { data } = await admin.storage.getBucket(DRIVER_DOCS_BUCKET);
  if (data) return;
  const { error } = await admin.storage.createBucket(DRIVER_DOCS_BUCKET, {
    public: false,
    fileSizeLimit: "4MB",
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
  });
  if (error && !/exists/i.test(error.message)) throw new Error(`Couldn't create the documents bucket: ${error.message}`);
}

/** A driver's vetting document (ID, proof of address, licence...). Private bucket, one object per upload. */
export async function uploadDriverDocument(params: {
  driverId: string;
  documentId: string;
  file: Blob;
  contentType: string;
  extension: string;
}): Promise<string> {
  await ensureDocsBucket();
  const key = `${params.driverId}/${params.documentId}.${params.extension}`;
  const { error } = await storageAdmin()
    .storage.from(DRIVER_DOCS_BUCKET)
    .upload(key, params.file, { contentType: params.contentType, upsert: false });
  if (error) throw new Error(`Document upload failed: ${error.message}`);
  return key;
}

export async function getDriverDocumentUrls(storageKeys: string[], expiresInSeconds = 300): Promise<Map<string, string | null>> {
  const result = new Map<string, string | null>();
  if (storageKeys.length === 0) return result;
  const { data, error } = await storageAdmin().storage.from(DRIVER_DOCS_BUCKET).createSignedUrls(storageKeys, expiresInSeconds);
  if (error || !data) {
    for (const k of storageKeys) result.set(k, null);
    return result;
  }
  for (const row of data) if (row.path) result.set(row.path, row.signedUrl ?? null);
  return result;
}

/** Signed URLs for many driver photos in one request; keys with no photo or a failure map to null. */
export async function getDriverPhotoUrls(storageKeys: string[], expiresInSeconds = 300): Promise<Map<string, string | null>> {
  const result = new Map<string, string | null>();
  if (storageKeys.length === 0) return result;
  const { data, error } = await storageAdmin()
    .storage.from(DRIVER_PHOTO_BUCKET)
    .createSignedUrls(storageKeys, expiresInSeconds);
  if (error || !data) {
    for (const k of storageKeys) result.set(k, null);
    return result;
  }
  for (const row of data) if (row.path) result.set(row.path, row.signedUrl ?? null);
  return result;
}

export async function deleteDriverPhoto(storageKey: string): Promise<void> {
  const { error } = await storageAdmin().storage.from(DRIVER_PHOTO_BUCKET).remove([storageKey]);
  if (error) {
    throw new Error(`Driver photo delete failed: ${error.message}`);
  }
}
