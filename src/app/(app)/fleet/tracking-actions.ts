"use server";

import { revalidatePath } from "next/cache";
import { createCartrackProviderFromEnv } from "@/lib/telematics/cartrack";
import { syncBikePositionAndVisits } from "@/lib/telematics/sync-position";
import { getCurrentOrg } from "@/lib/queries/org";
import { findBikeInOrg, orgUsesPlatformCartrack } from "@/lib/queries/ownership";
import type { FormResult } from "./actions";

/** "Where is it now?": fetches the bike's position from the tracker right away instead of waiting for the nightly sync. */
export async function refreshBikePosition(bikeId: string): Promise<FormResult> {
  const org = await getCurrentOrg();
  const bike = await findBikeInOrg(org.id, bikeId);
  if (!bike) return { ok: false, error: "Bike not found." };
  if (!bike.cartrackVehicleId) return { ok: false, error: "This bike has no tracker linked." };
  if (!(await orgUsesPlatformCartrack(org.id))) return { ok: false, error: "Tracker lookups aren't set up for this account." };

  let provider;
  try {
    provider = createCartrackProviderFromEnv();
  } catch {
    return { ok: false, error: "The tracker connection isn't configured." };
  }
  const out = await syncBikePositionAndVisits({ bike, provider });
  if (out.position === "failed") return { ok: false, error: "The tracker didn't return a position. Try again in a minute." };
  revalidatePath(`/fleet/${bikeId}`);
  revalidatePath("/");
  return { ok: true };
}
