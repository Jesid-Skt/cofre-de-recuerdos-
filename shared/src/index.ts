import { z } from "zod";

const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function migrateEnvelopeDesign(value: unknown): unknown {
  const design = asRecord(value);
  const body = asRecord(design.body);
  const flap = asRecord(design.flap);
  const card = asRecord(design.card);
  const ribbon = asRecord(design.ribbon);
  const seal = asRecord(design.seal);
  const waxSeal = asRecord(design.waxSeal);
  const baseColor = design.baseColor ?? body.color ?? "#b76e79";
  const innerLinerColor = design.innerLinerColor ?? card.color ?? "#fffaf0";
  const ribbonStyle = ribbon.style ?? (ribbon.enabled === false ? "none" : "vertical-band");

  return {
    ...design,
    shape: design.shape ?? "classic-pointed",
    size: design.size ?? "standard",
    paperTexture: design.paperTexture ?? "smooth-cotton",
    baseColor,
    innerLinerColor,
    body: { ...body, color: body.color ?? baseColor },
    flap: { ...flap, color: flap.color ?? baseColor },
    card: { ...card, color: card.color ?? innerLinerColor },
    ribbon: {
      ...ribbon,
      enabled: ribbon.enabled ?? ribbonStyle !== "none",
      style: ribbonStyle,
      color: ribbon.color ?? "#e5c687"
    },
    seal: {
      ...seal,
      enabled: seal.enabled ?? waxSeal.enabled ?? true,
      color: seal.color ?? waxSeal.color ?? "#a9473c",
      catalogId: seal.catalogId ?? "rose"
    },
    waxSeal: {
      ...waxSeal,
      enabled: waxSeal.enabled ?? seal.enabled ?? true,
      color: waxSeal.color ?? seal.color ?? "#a9473c",
      emblem: waxSeal.emblem ?? "botanical"
    }
  };
}

const legacyBodySchema = z.object({
  color: colorSchema.default("#b76e79"),
  material: z.enum(["matte", "silk", "paper"]).default("silk"),
  textureId: z.string().max(80).optional()
});

const legacyFlapSchema = z.object({
  color: colorSchema.default("#a85c69"),
  style: z.enum(["classic", "pointed"]).default("classic")
});

const legacyCardSchema = z.object({
  color: colorSchema.default("#fffaf0"),
  textColor: colorSchema.default("#483c32"),
  fontFamily: z.enum(["serif", "sans", "script"]).default("serif")
});

export const envelopeDesignSchema = z.preprocess(
  migrateEnvelopeDesign,
  z.object({
    version: z.literal(1),
    shape: z.enum(["classic-pointed", "rounded-flap", "baronial", "square"]).default("classic-pointed"),
    size: z.enum(["compact", "standard", "grand"]).default("standard"),
    paperTexture: z.enum(["smooth-cotton", "linen", "handmade-deckle", "pearl-shimmer"]).default("smooth-cotton"),
    baseColor: colorSchema.default("#b76e79"),
    innerLinerColor: colorSchema.default("#fffaf0"),
    body: legacyBodySchema,
    flap: legacyFlapSchema,
    card: legacyCardSchema,
    ribbon: z.object({
      enabled: z.boolean().default(true),
      style: z.enum(["none", "vertical-band", "cross-wrap", "velvet-bow"]).default("vertical-band"),
      color: colorSchema.default("#e5c687")
    }),
    seal: z.object({
      enabled: z.boolean().default(true),
      color: colorSchema.default("#a9473c"),
      catalogId: z.string().max(80).default("rose")
    }),
    waxSeal: z.object({
      enabled: z.boolean().default(true),
      color: colorSchema.default("#a9473c"),
      emblem: z.enum(["monogram", "botanical", "rings", "heart-crest", "star"]).default("botanical"),
      initials: z.string().trim().max(6).optional()
    }),
    decorations: z.array(z.object({
      catalogId: z.string().max(80),
      x: z.number().min(-1).max(1),
      y: z.number().min(-1).max(1),
      scale: z.number().min(0.25).max(2)
    })).max(12).default([])
  })
);

export type EnvelopeDesign = z.infer<typeof envelopeDesignSchema>;

export const defaultEnvelopeDesign: EnvelopeDesign = {
  version: 1,
  shape: "classic-pointed",
  size: "standard",
  paperTexture: "smooth-cotton",
  baseColor: "#b76e79",
  innerLinerColor: "#fffaf0",
  body: { color: "#b76e79", material: "silk" },
  flap: { color: "#a85c69", style: "classic" },
  card: { color: "#fffaf0", textColor: "#483c32", fontFamily: "serif" },
  ribbon: { enabled: true, style: "vertical-band", color: "#e5c687" },
  seal: { enabled: true, color: "#a9473c", catalogId: "rose" },
  waxSeal: { enabled: true, color: "#a9473c", emblem: "botanical" },
  decorations: []
};
