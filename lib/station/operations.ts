import "server-only";

import { ServiceError } from "@/lib/api/errors";
import { getStationSettings } from "@/lib/station/settings";

export async function assertOperationsActive() {
  if ((await getStationSettings()).operationsPaused) {
    throw new ServiceError(
      "FULL_STOP_ACTIVE",
      "Full stop is active. Resume operations before contacting a provider.",
      423,
    );
  }
}
