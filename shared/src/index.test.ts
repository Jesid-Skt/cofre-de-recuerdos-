import { describe, expect, it } from "vitest";
import { defaultEnvelopeDesign, envelopeDesignSchema } from "./index.js";

describe("envelope design contract", () => {
  it("accepts the shared default design", () => {
    expect(envelopeDesignSchema.safeParse(defaultEnvelopeDesign).success).toBe(true);
  });

  it("adds safe defaults while migrating a legacy envelope design", () => {
    const {
      shape: _shape,
      size: _size,
      paperTexture: _paperTexture,
      baseColor: _baseColor,
      innerLinerColor: _innerLinerColor,
      waxSeal: _waxSeal,
      ...legacyDesign
    } = defaultEnvelopeDesign;
    const legacy = {
      ...legacyDesign,
      ribbon: { enabled: false, color: "#e5c687" },
      seal: { enabled: false, color: "#a9473c", catalogId: "rose" }
    };

    const result = envelopeDesignSchema.safeParse(legacy);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toMatchObject({
      shape: "classic-pointed",
      size: "standard",
      paperTexture: "smooth-cotton",
      baseColor: legacyDesign.body.color,
      innerLinerColor: legacyDesign.card.color,
      ribbon: { enabled: false, style: "none" },
      waxSeal: { enabled: false, emblem: "botanical" }
    });
  });

  it("accepts the extended shape, texture, ribbon, and seal options", () => {
    const result = envelopeDesignSchema.safeParse({
      version: 1,
      shape: "baronial",
      size: "grand",
      paperTexture: "pearl-shimmer",
      baseColor: "#f5e6d3",
      innerLinerColor: "#f7e5ec",
      ribbon: { style: "velvet-bow", color: "#b99a60" },
      waxSeal: { enabled: true, color: "#824852", emblem: "monogram", initials: "SL" }
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.ribbon).toMatchObject({ enabled: true, style: "velvet-bow" });
    expect(result.data.waxSeal).toMatchObject({ emblem: "monogram", initials: "SL" });
  });

  it("rejects unsupported versions, unsafe colors, and excessive decorations", () => {
    expect(envelopeDesignSchema.safeParse({ ...defaultEnvelopeDesign, version: 2 }).success).toBe(false);
    expect(envelopeDesignSchema.safeParse({ ...defaultEnvelopeDesign, shape: "oval" }).success).toBe(false);
    expect(envelopeDesignSchema.safeParse({
      ...defaultEnvelopeDesign,
      body: { ...defaultEnvelopeDesign.body, color: "red" }
    }).success).toBe(false);
    expect(envelopeDesignSchema.safeParse({
      ...defaultEnvelopeDesign,
      decorations: Array.from({ length: 13 }, () => ({ catalogId: "flower", x: 0, y: 0, scale: 1 }))
    }).success).toBe(false);
  });
});
