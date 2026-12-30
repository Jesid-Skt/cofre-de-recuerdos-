export type ChestPhase =
  | "closed"
  | "opening_chest"
  | "selecting_envelope"
  | "opening_envelope"
  | "timelapse";

export interface ChestMachineState {
  phase: ChestPhase;
  selectedEnvelopeId: string | null;
  reviewedEnvelopeIds: string[];
  carouselRotation: number;
}

export type ChestAction =
  | { type: "OPEN_CHEST" }
  | { type: "CHEST_OPENED" }
  | { type: "ROTATE_CAROUSEL"; deltaRadians: number }
  | { type: "SELECT_ENVELOPE"; envelopeId: string }
  | { type: "ENVELOPE_OPENED" }
  | { type: "PLAYER_COMPLETE" }
  | { type: "BACK_TO_SELECTION" };

export const initialChestState: ChestMachineState = {
  phase: "closed",
  selectedEnvelopeId: null,
  reviewedEnvelopeIds: [],
  carouselRotation: 0
};

function normalizeAngle(angle: number): number {
  const fullTurn = Math.PI * 2;
  return ((angle + Math.PI) % fullTurn + fullTurn) % fullTurn - Math.PI;
}

export function getCarouselFrontIndex(envelopeCount: number, rotation: number): number | null {
  if (envelopeCount <= 0 || !Number.isFinite(rotation)) return null;

  let frontIndex = 0;
  let frontScore = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < envelopeCount; index += 1) {
    const angle = (index / envelopeCount) * Math.PI * 2 + rotation;
    const score = Math.cos(angle);
    if (score > frontScore) {
      frontScore = score;
      frontIndex = index;
    }
  }
  return frontIndex;
}

export interface CarouselFanSlot {
  index: number;
  relativeIndex: number;
  angle: number;
}

export function getCarouselFanSlots(envelopeCount: number, frontIndex: number): CarouselFanSlot[] {
  if (
    envelopeCount <= 0 ||
    !Number.isInteger(frontIndex) ||
    frontIndex < 0 ||
    frontIndex >= envelopeCount
  ) return [];

  const maxFanAngle = Math.min(2.2, (envelopeCount - 1) * 0.25);
  const angleStep = envelopeCount > 1 ? maxFanAngle / (envelopeCount - 1) : 0;
  const halfCount = Math.floor(envelopeCount / 2);

  return Array.from({ length: envelopeCount }, (_, index) => {
    const relativeIndex = (
      ((index - frontIndex + halfCount) % envelopeCount) + envelopeCount
    ) % envelopeCount - halfCount;
    return {
      index,
      relativeIndex,
      angle: relativeIndex * angleStep
    };
  });
}

export function transitionChest(
  state: ChestMachineState,
  action: ChestAction,
  totalEnvelopes: number
): ChestMachineState {
  switch (action.type) {
    case "OPEN_CHEST":
      return state.phase === "closed"
        ? { ...state, phase: "opening_chest" }
        : state;
    case "CHEST_OPENED":
      return state.phase === "opening_chest"
        ? { ...state, phase: "selecting_envelope" }
        : state;
    case "ROTATE_CAROUSEL":
      return state.phase === "selecting_envelope" &&
        totalEnvelopes > 0 &&
        Number.isFinite(action.deltaRadians)
        ? { ...state, carouselRotation: normalizeAngle(state.carouselRotation + action.deltaRadians) }
        : state;
    case "SELECT_ENVELOPE":
      return state.phase === "selecting_envelope" &&
        totalEnvelopes > 0 &&
        action.envelopeId.trim().length > 0
        ? { ...state, phase: "opening_envelope", selectedEnvelopeId: action.envelopeId }
        : state;
    case "ENVELOPE_OPENED":
      return state.phase === "opening_envelope"
        ? { ...state, phase: "timelapse" }
        : state;
    case "PLAYER_COMPLETE":
      return state.phase === "timelapse" && state.selectedEnvelopeId
        ? {
            ...state,
            phase: "selecting_envelope",
            reviewedEnvelopeIds: [...new Set([...state.reviewedEnvelopeIds, state.selectedEnvelopeId])]
          }
        : state;
    case "BACK_TO_SELECTION":
      return state.phase === "opening_envelope"
        ? { ...state, phase: "selecting_envelope" }
        : state;
  }
}
