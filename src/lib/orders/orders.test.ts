import { describe, expect, it } from "vitest";
import { ORDER_CODE_PATTERN, generateOrderCode } from "./code";
import { computeTotals, mergeLines } from "./pricing";
import { canTransition, nextStatus } from "./status";

describe("order status flow", () => {
  it("follows the delivery flow", () => {
    expect(nextStatus("new", "delivery")).toBe("confirmed");
    expect(nextStatus("packing", "delivery")).toBe("out_for_delivery");
    expect(nextStatus("out_for_delivery", "delivery")).toBe("completed");
    expect(nextStatus("completed", "delivery")).toBeNull();
  });

  it("follows the pickup flow", () => {
    expect(nextStatus("packing", "pickup")).toBe("ready_for_pickup");
    expect(nextStatus("ready_for_pickup", "pickup")).toBe("completed");
  });

  it("blocks skipping steps, going backwards and leaving final states", () => {
    expect(canTransition("new", "packing", "delivery")).toBe(false);
    expect(canTransition("packing", "confirmed", "delivery")).toBe(false);
    expect(canTransition("packing", "ready_for_pickup", "delivery")).toBe(false);
    expect(canTransition("completed", "cancelled", "delivery")).toBe(false);
    expect(canTransition("cancelled", "new", "pickup")).toBe(false);
  });

  it("allows cancelling any open order", () => {
    expect(canTransition("new", "cancelled", "delivery")).toBe(true);
    expect(canTransition("ready_for_pickup", "cancelled", "pickup")).toBe(true);
  });
});

describe("computeTotals", () => {
  const rules = { deliveryFeeCents: 150_00, freeDeliveryThresholdCents: 0 };
  const lines = [
    { variantId: "a", unitPriceCents: 900_00, quantity: 2 },
    { variantId: "b", unitPriceCents: 1_650_00, quantity: 1 },
  ];

  it("adds the delivery fee for delivery orders", () => {
    expect(computeTotals(lines, "delivery", rules)).toEqual({
      subtotalCents: 3_450_00,
      deliveryFeeCents: 150_00,
      totalCents: 3_600_00,
    });
  });

  it("charges no delivery fee for pickup", () => {
    expect(computeTotals(lines, "pickup", rules).deliveryFeeCents).toBe(0);
  });

  it("applies free delivery above the threshold", () => {
    const free = computeTotals(lines, "delivery", { ...rules, freeDeliveryThresholdCents: 3_000_00 });
    expect(free.deliveryFeeCents).toBe(0);
    expect(free.totalCents).toBe(3_450_00);
  });

  it("rejects empty orders and invalid quantities", () => {
    expect(() => computeTotals([], "pickup", rules)).toThrow();
    expect(() =>
      computeTotals([{ variantId: "a", unitPriceCents: 100, quantity: 0 }], "pickup", rules),
    ).toThrow();
  });

  it("merges duplicate lines", () => {
    expect(
      mergeLines([
        { variantId: "a", quantity: 1 },
        { variantId: "a", quantity: 2 },
        { variantId: "b", quantity: 1 },
      ]),
    ).toEqual([
      { variantId: "a", quantity: 3 },
      { variantId: "b", quantity: 1 },
    ]);
  });
});

describe("generateOrderCode", () => {
  it("produces readable codes", () => {
    for (let i = 0; i < 200; i++) expect(generateOrderCode()).toMatch(ORDER_CODE_PATTERN);
  });
});
