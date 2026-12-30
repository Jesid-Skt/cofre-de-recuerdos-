import { describe, expect, it } from "vitest";
import { buildEnvelopeSlides } from "./envelopeSlides";
import {
  getCarouselFanSlots,
  getCarouselFrontIndex,
  initialChestState,
  transitionChest,
  type ChestMachineState
} from "./chestMachine";
import { getServerRemainingMs } from "./treasureChestApi";

describe("buildEnvelopeSlides", () => {
  it("orders the intro, message, images, and videos as story slides", () => {
    expect(buildEnvelopeSlides({
      guestName: "Ana",
      createdAt: "2026-12-31T12:00:00.000Z",
      message: "Felicidades",
      assets: [
        { url: "photo.jpg", resourceType: "image" },
        { url: "clip.mp4", resourceType: "video" },
        { url: "", resourceType: "image" },
        { url: "other.bin", resourceType: "raw" }
      ]
    })).toEqual([
      { type: "intro", sender: "Ana", createdAt: "2026-12-31T12:00:00.000Z" },
      { type: "text", message: "Felicidades" },
      { type: "image", url: "photo.jpg" },
      { type: "video", url: "clip.mp4" }
    ]);
  });

  it("omits an empty message slide", () => {
    expect(buildEnvelopeSlides({
      guestName: "Ana",
      createdAt: "2026-12-31T12:00:00.000Z",
      message: "   "
    })).toHaveLength(1);
  });
});

describe("treasure chest state machine", () => {
  it("opens the chest, lets the user choose any envelope, and marks it reviewed", () => {
    let state: ChestMachineState = initialChestState;
    state = transitionChest(state, { type: "OPEN_CHEST" }, 2);
    expect(state.phase).toBe("opening_chest");
    state = transitionChest(state, { type: "CHEST_OPENED" }, 2);
    expect(state.phase).toBe("selecting_envelope");
    state = transitionChest(state, { type: "SELECT_ENVELOPE", envelopeId: "envelope-2" }, 2);
    expect(state).toMatchObject({ phase: "opening_envelope", selectedEnvelopeId: "envelope-2" });
    state = transitionChest(state, { type: "ENVELOPE_OPENED" }, 2);
    expect(state.phase).toBe("timelapse");
    state = transitionChest(state, { type: "PLAYER_COMPLETE" }, 2);
    expect(state).toEqual({
      phase: "selecting_envelope",
      selectedEnvelopeId: "envelope-2",
      reviewedEnvelopeIds: ["envelope-2"],
      carouselRotation: 0
    });
  });

  it("allows opening an empty chest but rejects envelope selection without envelopes", () => {
    const opening = transitionChest(initialChestState, { type: "OPEN_CHEST" }, 0);
    const selection = transitionChest(opening, { type: "CHEST_OPENED" }, 0);
    expect(selection.phase).toBe("selecting_envelope");
    expect(transitionChest(selection, { type: "SELECT_ENVELOPE", envelopeId: "missing" }, 0)).toBe(selection);
  });

  it("ignores actions that do not match the current phase", () => {
    expect(transitionChest(initialChestState, { type: "PLAYER_COMPLETE" }, 1)).toBe(initialChestState);
    const opening = transitionChest(initialChestState, { type: "OPEN_CHEST" }, 1);
    expect(transitionChest(opening, { type: "SELECT_ENVELOPE", envelopeId: "one" }, 1)).toBe(opening);
    const selection = transitionChest(opening, { type: "CHEST_OPENED" }, 1);
    expect(transitionChest(selection, { type: "SELECT_ENVELOPE", envelopeId: " " }, 1)).toBe(selection);
  });

  it("rotates the front envelope through machine state and wraps angles", () => {
    const opening = transitionChest(initialChestState, { type: "OPEN_CHEST" }, 4);
    const selection = transitionChest(opening, { type: "CHEST_OPENED" }, 4);
    const step = (Math.PI * 2) / 4;
    const rotated = transitionChest(selection, { type: "ROTATE_CAROUSEL", deltaRadians: -step }, 4);

    expect(rotated.carouselRotation).toBeCloseTo(-step);
    expect(getCarouselFrontIndex(4, rotated.carouselRotation)).toBe(1);
    expect(getCarouselFrontIndex(0, 0)).toBeNull();
    expect(transitionChest(initialChestState, { type: "ROTATE_CAROUSEL", deltaRadians: 1 }, 4)).toBe(initialChestState);

    const wrapped = transitionChest(rotated, { type: "ROTATE_CAROUSEL", deltaRadians: Math.PI * 4 }, 4);
    expect(wrapped.carouselRotation).toBeCloseTo(rotated.carouselRotation);
  });

  it("places every real envelope in the fan and keeps the selected envelope centered", () => {
    const slots = getCarouselFanSlots(8, 5);

    expect(slots).toHaveLength(8);
    expect(new Set(slots.map(slot => slot.index)).size).toBe(8);
    expect(slots.find(slot => slot.index === 5)).toMatchObject({
      relativeIndex: 0,
      angle: 0
    });
    expect(Math.max(...slots.map(slot => Math.abs(slot.angle)))).toBeLessThanOrEqual(1.1);
    expect(getCarouselFanSlots(0, 0)).toEqual([]);
    expect(getCarouselFanSlots(4, 4)).toEqual([]);
  });
});

describe("server-synchronized countdown", () => {
  it("counts from server time using elapsed monotonic client time", () => {
    expect(getServerRemainingMs({
      serverTime: "2026-12-30T04:00:00.000Z",
      unlockAt: "2026-12-31T05:00:00.000Z",
      receivedAt: 500
    }, 2500)).toBe(25 * 60 * 60 * 1000 - 2000);
  });

  it("rejects invalid server timestamps instead of opening the gate", () => {
    expect(Number.isNaN(getServerRemainingMs({
      serverTime: "invalid",
      unlockAt: "2026-12-31T05:00:00.000Z",
      receivedAt: 500
    }, 1000))).toBe(true);
  });
});
