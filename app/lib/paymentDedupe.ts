import { createHash } from "node:crypto";

export function paymentDedupeKey(input: {
  requesterId: string;
  maintenanceId: string;
  societyId: string;
  paymentMethod: string;
}): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        requesterId: input.requesterId,
        maintenanceId: input.maintenanceId,
        societyId: input.societyId,
        paymentMethod: input.paymentMethod,
      })
    )
    .digest("hex");
}
