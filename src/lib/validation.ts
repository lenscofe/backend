import { z } from "zod";
import { normalizeEthiopianPhone } from "./phone";

export const phoneSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const normalized = normalizeEthiopianPhone(v);
    if (!normalized) {
      ctx.addIssue({ code: "custom", message: "Enter a valid Ethiopian mobile number (09… or +2519…)" });
      return z.NEVER;
    }
    return normalized;
  });

export const cartLineSchema = z.object({
  variantId: z.uuid(),
  quantity: z.number().int().min(1).max(50),
});

export const checkoutSchema = z
  .object({
    idempotencyKey: z.uuid(),
    name: z.string().trim().min(2, "Please enter your name").max(80),
    phone: phoneSchema,
    fulfillment: z.enum(["delivery", "pickup"]),
    deliveryAddress: z.string().trim().max(300).optional(),
    notes: z.string().trim().max(500).optional(),
    items: z.array(cartLineSchema).min(1, "Your bag is empty").max(30),
  })
  .superRefine((v, ctx) => {
    if (v.fulfillment !== "delivery") return;
    // Short area names are real Addis addresses (CMC, Bole, Asko); staff call to confirm details.
    if (!v.deliveryAddress) {
      ctx.addIssue({ code: "custom", path: ["deliveryAddress"], message: "Please enter a delivery address" });
    } else if (v.deliveryAddress.length < 3) {
      ctx.addIssue({
        code: "custom",
        path: ["deliveryAddress"],
        message: "Please add your area or a landmark, e.g. Bole, near Edna Mall",
      });
    }
  });

export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const bulkRequestSchema = z.object({
  businessName: z.string().trim().min(2, "Please enter the business name").max(120),
  contactName: z.string().trim().max(80).optional(),
  phone: phoneSchema,
  coffeePreference: z.string().trim().max(80).optional(),
  quantityKg: z.coerce
    .number({ message: "Enter the quantity in kg" })
    .min(5, "Bulk orders start at 5 kg")
    .max(10000),
  notes: z.string().trim().max(1000).optional(),
  // Honeypot: real users never see or fill this field.
  website: z.string().max(0).optional(),
});

export type BulkRequestInput = z.infer<typeof bulkRequestSchema>;

/** Flattens Zod errors to { field: "first message" } for forms. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    out[key] ??= issue.message;
  }
  return out;
}
