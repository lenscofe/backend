import { db } from "../db";
import { bulkRequests } from "../db/schema";
import { runInBackground } from "../lib/background";
import type { BulkRequestInput } from "../lib/validation";
import { notifyStaffBulkRequest } from "./telegram/notifications";

export async function createBulkRequest(input: BulkRequestInput): Promise<string> {
  const [row] = await db
    .insert(bulkRequests)
    .values({
      businessName: input.businessName,
      contactName: input.contactName || null,
      phone: input.phone,
      coffeePreference: input.coffeePreference || null,
      quantityKg: input.quantityKg,
      notes: input.notes || null,
    })
    .returning({ id: bulkRequests.id });
  runInBackground("bulk request notification", () => notifyStaffBulkRequest(row.id));
  return row.id;
}
