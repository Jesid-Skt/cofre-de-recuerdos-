import { create } from "zustand";
import { defaultEnvelopeDesign, type EnvelopeDesign } from "@cofre/shared";

interface EnvelopeStudioState {
  design: EnvelopeDesign;
  setDesign: (design: EnvelopeDesign) => void;
  setShape: (shape: EnvelopeDesign["shape"]) => void;
  setSize: (size: EnvelopeDesign["size"]) => void;
  setPaperTexture: (texture: EnvelopeDesign["paperTexture"]) => void;
  setBaseColor: (color: string) => void;
  setInnerLinerColor: (color: string) => void;
  setBodyColor: (color: string) => void;
  setFlapColor: (color: string) => void;
  setCardColor: (color: string) => void;
  setRibbonStyle: (style: EnvelopeDesign["ribbon"]["style"]) => void;
  setRibbonColor: (color: string) => void;
  setRibbonEnabled: (enabled: boolean) => void;
  setWaxSealEmblem: (emblem: EnvelopeDesign["waxSeal"]["emblem"]) => void;
  setWaxSealColor: (color: string) => void;
  setWaxSealInitials: (initials: string) => void;
  setWaxSealEnabled: (enabled: boolean) => void;
  setSealEnabled: (enabled: boolean) => void;
  resetDesign: () => void;
}

export const useEnvelopeStudioStore = create<EnvelopeStudioState>((set) => ({
  design: defaultEnvelopeDesign,
  setDesign: (design) => set({ design }),
  setShape: (shape) => set((state) => ({ design: { ...state.design, shape } })),
  setSize: (size) => set((state) => ({ design: { ...state.design, size } })),
  setPaperTexture: (paperTexture) => set((state) => ({ design: { ...state.design, paperTexture } })),
  setBaseColor: (color) =>
    set((state) => ({
      design: {
        ...state.design,
        baseColor: color,
        body: { ...state.design.body, color }
      }
    })),
  setInnerLinerColor: (color) =>
    set((state) => ({
      design: {
        ...state.design,
        innerLinerColor: color,
        card: { ...state.design.card, color }
      }
    })),
  setBodyColor: (color) =>
    set((state) => ({
      design: { ...state.design, baseColor: color, body: { ...state.design.body, color } },
    })),
  setFlapColor: (color) =>
    set((state) => ({
      design: { ...state.design, flap: { ...state.design.flap, color } },
    })),
  setCardColor: (color) =>
    set((state) => ({
      design: { ...state.design, innerLinerColor: color, card: { ...state.design.card, color } },
    })),
  setRibbonStyle: (style) =>
    set((state) => ({
      design: {
        ...state.design,
        ribbon: { ...state.design.ribbon, style, enabled: style !== "none" }
      }
    })),
  setRibbonColor: (color) =>
    set((state) => ({ design: { ...state.design, ribbon: { ...state.design.ribbon, color } } })),
  setRibbonEnabled: (enabled) =>
    set((state) => ({
      design: {
        ...state.design,
        ribbon: {
          ...state.design.ribbon,
          enabled,
          style: enabled
            ? state.design.ribbon.style === "none" ? "vertical-band" : state.design.ribbon.style
            : "none"
        }
      },
    })),
  setWaxSealEmblem: (emblem) =>
    set((state) => ({ design: { ...state.design, waxSeal: { ...state.design.waxSeal, emblem } } })),
  setWaxSealColor: (color) =>
    set((state) => ({
      design: {
        ...state.design,
        waxSeal: { ...state.design.waxSeal, color },
        seal: { ...state.design.seal, color }
      }
    })),
  setWaxSealInitials: (initials) =>
    set((state) => ({ design: { ...state.design, waxSeal: { ...state.design.waxSeal, initials } } })),
  setWaxSealEnabled: (enabled) =>
    set((state) => ({
      design: {
        ...state.design,
        waxSeal: { ...state.design.waxSeal, enabled },
        seal: { ...state.design.seal, enabled }
      }
    })),
  setSealEnabled: (enabled) =>
    set((state) => ({
      design: {
        ...state.design,
        waxSeal: { ...state.design.waxSeal, enabled },
        seal: { ...state.design.seal, enabled }
      },
    })),
  resetDesign: () => set({ design: defaultEnvelopeDesign }),
}));
