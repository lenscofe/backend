import { describe, expect, it } from "vitest";
import { withMediaUrls, mediaPreviews } from "../../services/content";
import { defaultSectionContent, parseSectionContent, RESERVED_ANCHORS, SECTION_TYPES } from "./sections";
import { shopSettingsInputSchema, shopSettingsSchema } from "./settings";

describe("section design controls", () => {
  it("content saved before design controls existed parses with every control on auto", () => {
    // Exactly what the live database holds for a hero today.
    const old = {
      eyebrow: "New harvest",
      title: "Yirgacheffe.",
      subtitle: "Bright.",
      primaryLabel: "Buy",
      primaryHref: "/beans/yirgacheffe",
      secondaryLabel: "Learn more",
      secondaryHref: "#beans",
      image: null,
    };
    const hero = parseSectionContent("hero", old);
    expect(hero.design).toEqual({
      background: "auto",
      backgroundImage: null,
      overlay: 55,
      spacing: "auto",
      align: "auto",
      headingSize: "auto",
      animation: "auto",
      anchor: "",
      hideOn: "none",
    });
    expect(hero.layout).toBe("centered");
    expect(hero.imageStyle).toMatchObject({
      focusX: 50,
      focusY: 50,
      fit: "cover",
      shape: "auto",
      size: "medium",
    });
    expect(hero.title).toBe("Yirgacheffe.");
  });

  it("every section type gets design defaults", () => {
    for (const type of SECTION_TYPES) {
      expect(defaultSectionContent(type).design.background).toBe("auto");
    }
  });

  it("old gallery items get a centred focus point; layout defaults keep the 3-column square grid", () => {
    const g = parseSectionContent("gallery", { title: "", images: [{ image: "site/a.jpg", alt: "" }] });
    expect(g.images[0]).toEqual({ image: "site/a.jpg", alt: "", focusX: 50, focusY: 50 });
    expect(g).toMatchObject({ layout: "grid", columns: "3", shape: "square" });
  });

  it("coffee tiles default to the sideways-scrolling row; grid stays available", () => {
    expect(parseSectionContent("product_tiles", { title: "Choose" }).layout).toBe("carousel");
    expect(parseSectionContent("product_tiles", { layout: "grid" }).layout).toBe("grid");
    expect(() => parseSectionContent("product_tiles", { layout: "list" })).toThrow();
  });

  it("banner keeps its image on the right by default", () => {
    expect(parseSectionContent("banner", { title: "Hi" }).imageSide).toBe("right");
  });

  it("rejects out-of-range or unsafe values", () => {
    expect(() => parseSectionContent("hero", { design: { anchor: "Our Story!" } })).toThrow();
    expect(() => parseSectionContent("hero", { design: { overlay: 95 } })).toThrow();
    expect(() => parseSectionContent("hero", { imageStyle: { focusX: 101 } })).toThrow();
    expect(() => parseSectionContent("hero", { design: { background: "pink" } })).toThrow();
    expect(() => parseSectionContent("gallery", { columns: "5" })).toThrow();
  });

  it("reserved link names are refused on save, never when published content is read", () => {
    // The save check (updateSectionDraft) uses RESERVED_ANCHORS; the schema must keep parsing them,
    // or adding a name later would make published sections vanish from the website.
    expect(RESERVED_ANCHORS.has("main")).toBe(true);
    expect(RESERVED_ANCHORS.has("beans")).toBe(true);
    expect(RESERVED_ANCHORS.has("beans-2")).toBe(false);
    expect(parseSectionContent("faq", { design: { anchor: "Visit" } }).design.anchor).toBe("visit");
  });

  it("anchors are lower-cased and trimmed", () => {
    expect(parseSectionContent("faq", { design: { anchor: " Questions " } }).design.anchor).toBe("questions");
  });
});

describe("background image URLs", () => {
  it("public content carries an absolute background URL and admin previews include it", () => {
    const c = parseSectionContent("features", {
      design: { background: "image", backgroundImage: "site/bg.jpg" },
    });
    const out = withMediaUrls(c) as typeof c;
    expect(out.design.backgroundImage).toMatch(/^https?:\/\/.+\/site\/bg\.jpg$/);
    expect(c.design.backgroundImage).toBe("site/bg.jpg"); // the stored value is not changed
    expect(Object.keys(mediaPreviews(c))).toEqual(["site/bg.jpg"]);
  });
});

describe("footer settings", () => {
  it("settings saved before the footer existed get the old footer's links and text", () => {
    const s = shopSettingsSchema.parse({ shopName: "LENS Coffee" });
    expect(s.footer.columns).toHaveLength(1);
    expect(s.footer.columns[0].title).toBe("Shop");
    expect(s.footer.columns[0].links.map((l) => l.href)).toEqual([
      "/#beans",
      "/#roast",
      "/#business",
      "/#visit",
      "/bag",
    ]);
    expect(s.footer).toMatchObject({
      showPages: true,
      showSocials: true,
      bigWordmark: true,
      showOpenNow: true,
    });
  });

  it("rejects footer links without a label or with an unsafe address", () => {
    const bad = (links: unknown) =>
      shopSettingsSchema.safeParse({ footer: { columns: [{ title: "Shop", links }] } }).success;
    expect(bad([{ label: "", href: "/bag" }])).toBe(false);
    expect(bad([{ label: "Bag", href: "" }])).toBe(false);
    expect(bad([{ label: "X", href: "javascript:alert(1)" }])).toBe(false);
    expect(bad([{ label: "Bag", href: "/bag" }])).toBe(true);
  });

  it("Shop info saves drop any footer sent with them (it has its own save)", () => {
    expect("footer" in shopSettingsInputSchema.parse({ shopName: "LENS Coffee" })).toBe(false);
    expect("footer" in shopSettingsInputSchema.parse({ footer: { headline: "Old tab" } })).toBe(false);
  });

  it("the 3D coffee story starts on the first coffee and drops an old sky photo", () => {
    const c = defaultSectionContent("origin_3d");
    expect(c.productSlug).toBe("");
    expect("image" in parseSectionContent("origin_3d", { image: "/x.jpg" })).toBe(false);
    expect(c.title.length).toBeGreaterThan(0);
    expect(c.design.background).toBe("auto");
    expect(() => parseSectionContent("origin_3d", { title: "" })).toThrow();
  });

  it("lets staff choose the 3D story's coffees, chapters and words, defaulting to today's story", () => {
    const c = defaultSectionContent("origin_3d");
    expect(c.productSlugs).toEqual([]);
    expect([c.chapterStep, c.chapterFacts, c.chapterStorm, c.chapterBrew, c.chapterLineup]).toEqual([
      "on",
      "on",
      "on",
      "on",
      "on",
    ]);
    expect(c.brewWord1).toBe("Ground.");
    expect(c.lineupTitle).toBe("");
    const edited = parseSectionContent("origin_3d", {
      productSlugs: ["guji", "sidama"],
      chapterStorm: "off",
      brewWord2: "Brewed slowly.",
    });
    expect(edited.productSlugs).toEqual(["guji", "sidama"]);
    expect(
      parseSectionContent("origin_3d", { productSlugs: ["guji", "guji", "sidama"] }).productSlugs,
    ).toEqual(["guji", "sidama"]);
    expect(edited.chapterStorm).toBe("off");
    expect(edited.brewWord2).toBe("Brewed slowly.");
    // A chapter is on or off, nothing else; a step's word can't be empty.
    expect(() => parseSectionContent("origin_3d", { chapterBrew: "maybe" })).toThrow();
    expect(() => parseSectionContent("origin_3d", { brewWord1: "" })).toThrow();
  });
});
