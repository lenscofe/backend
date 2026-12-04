import { describe, expect, it } from "vitest";
import { defaultSectionContent, parseSectionContent, SECTION_TYPES } from "./content/sections";
import { formatEtb, parseEtbToCents } from "./money";
import { normalizeEthiopianPhone } from "./phone";
import { checkoutSchema } from "./validation";

describe("normalizeEthiopianPhone", () => {
  it.each([
    ["0911223344", "+251911223344"],
    ["+251 911 22 33 44", "+251911223344"],
    ["251711223344", "+251711223344"],
    ["911223344", "+251911223344"],
  ])("%s → %s", (input, expected) => {
    expect(normalizeEthiopianPhone(input)).toBe(expected);
  });

  it("rejects invalid numbers", () => {
    expect(normalizeEthiopianPhone("0111223344")).toBeNull();
    expect(normalizeEthiopianPhone("12345")).toBeNull();
  });
});

describe("money", () => {
  it("formats and parses ETB", () => {
    expect(formatEtb(125000)).toBe("1,250 ETB");
    expect(parseEtbToCents("1,250.5")).toBe(125050);
    expect(() => parseEtbToCents("-3")).toThrow();
    expect(() => parseEtbToCents("1.234")).toThrow();
  });
});

describe("checkoutSchema", () => {
  const base = {
    idempotencyKey: "6f1c8a2e-0b7e-4c1d-9a51-0f3b2f0d9c11",
    name: "Abebe",
    phone: "0911223344",
    items: [{ variantId: "0b8f1a52-7d43-4b9b-8a77-5c0f6c1f3e21", quantity: 2 }],
  };

  it("requires an address for delivery", () => {
    const r = checkoutSchema.safeParse({ ...base, fulfillment: "delivery" });
    expect(r.success).toBe(false);
  });

  it("accepts short Addis area names as a delivery address", () => {
    for (const a of ["Asko", "CMC", "Bole"]) {
      expect(checkoutSchema.safeParse({ ...base, fulfillment: "delivery", deliveryAddress: a }).success).toBe(
        true,
      );
    }
  });

  it("explains an address that is too short instead of saying it is missing", () => {
    const r = checkoutSchema.safeParse({ ...base, fulfillment: "delivery", deliveryAddress: "B" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toMatch(/area or a landmark/);
  });

  it("accepts pickup without an address and normalizes the phone", () => {
    const r = checkoutSchema.parse({ ...base, fulfillment: "pickup" });
    expect(r.phone).toBe("+251911223344");
  });
});

describe("section schemas", () => {
  it("every section type has valid defaults", () => {
    for (const type of SECTION_TYPES) {
      expect(() => parseSectionContent(type, defaultSectionContent(type))).not.toThrow();
    }
  });

  it("rejects unsafe links", () => {
    expect(() =>
      parseSectionContent("hero", { ...defaultSectionContent("hero"), primaryHref: "javascript:alert(1)" }),
    ).toThrow();
  });
});
