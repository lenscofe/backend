import { describe, expect, it } from "vitest";
import { createPageSchema, pageKeySchema, pageMetaSchema } from "./pages";
import { productDetailsSchema, readProductDetails } from "./product-details";
import { defaultSectionContent, parseSectionContent } from "./sections";

describe("custom page slugs", () => {
  it("accepts simple lowercase slugs and normalises case", () => {
    expect(createPageSchema.parse({ slug: "Our-Story", title: "Our story" }).slug).toBe("our-story");
  });

  it("rejects slugs the website already uses", () => {
    for (const slug of ["home", "beans", "bag", "order", "api", "admin"]) {
      expect(createPageSchema.safeParse({ slug, title: "x" }).success).toBe(false);
    }
  });

  it("rejects spaces, slashes and leading dashes", () => {
    for (const slug of ["our story", "a/b", "-story", "story-", "x"]) {
      expect(createPageSchema.safeParse({ slug, title: "x" }).success).toBe(false);
    }
  });

  it("allows home as a page key for section requests", () => {
    expect(pageKeySchema.parse("home")).toBe("home");
    expect(pageKeySchema.parse("story")).toBe("story");
    expect(pageKeySchema.safeParse("beans").success).toBe(false);
  });

  it("fills page settings defaults", () => {
    expect(pageMetaSchema.parse({ title: "Story" })).toEqual({
      title: "Story",
      description: "",
      showInNav: false,
      navLabel: "",
      visible: true,
      sortOrder: 0,
    });
  });
});

describe("product details", () => {
  it("parses an old product with no details", () => {
    expect(readProductDetails({})).toEqual(productDetailsSchema.parse({}));
    expect(readProductDetails(null).brewGuide).toEqual([]);
  });

  it("falls back to empty details when stored data is invalid", () => {
    expect(readProductDetails({ acidity: 9 }).acidity).toBe(0);
  });

  it("limits flavour scales to 0–5 and brew guide to 6 steps", () => {
    expect(productDetailsSchema.safeParse({ body: 6 }).success).toBe(false);
    const step = { value: "15 g", label: "Coffee" };
    expect(productDetailsSchema.safeParse({ brewGuide: Array(7).fill(step) }).success).toBe(false);
  });
});

describe("bag text", () => {
  it("is empty (the standard words) for a coffee saved before it existed", () => {
    const { bag } = readProductDetails({ producer: "Hambela" });
    expect(Object.values(bag).every((w) => w === "")).toBe(true);
  });

  it("keeps the words staff typed, trimmed, and the rest empty", () => {
    const { bag } = productDetailsSchema.parse({ bag: { line1: " Single origin ", storage: "-" } });
    expect(bag.line1).toBe("Single origin");
    expect(bag.storage).toBe("-");
    expect(bag.name).toBe("");
  });

  it("limits each line to what fits on the bag", () => {
    expect(productDetailsSchema.safeParse({ bag: { line1: "x".repeat(51) } }).success).toBe(false);
  });
});

describe("new section types", () => {
  it("features come with three starter cards", () => {
    expect(defaultSectionContent("features").items).toHaveLength(3);
  });

  it("testimonials and stats start empty (no invented quotes or numbers)", () => {
    expect(defaultSectionContent("testimonials").items).toEqual([]);
    expect(defaultSectionContent("stats").items).toEqual([]);
  });

  it("stats are capped at four", () => {
    const item = { value: "1", label: "x" };
    expect(() => parseSectionContent("stats", { items: Array(5).fill(item) })).toThrow();
  });
});
