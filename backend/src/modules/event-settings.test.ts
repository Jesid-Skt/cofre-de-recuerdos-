import { describe, expect, it } from "vitest";
import {
  canOpenChest,
  createChestAccessToken,
  createChestPath,
  createEventSlug,
  createGuestInviteToken,
  createGuestPath,
  getUnlockAt,
  resolveUnlockAt
} from "./event-settings.js";

describe("event chest settings", () => {
  it("derives unlockAt from the event's calendar date in its timezone", () => {
    expect(getUnlockAt(new Date("2026-12-31T00:00:00.000Z")).toISOString())
      .toBe("2026-12-31T05:00:00.000Z");
  });

  it("uses an explicitly configured unlockAt and supports timezone offsets", () => {
    expect(resolveUnlockAt("2026-12-31", {
      timezone: "America/New_York",
      unlockAt: "2026-12-30T22:00:00-05:00"
    }).toISOString()).toBe("2026-12-31T03:00:00.000Z");
  });

  it("only lets an owner use an enabled early-open override", () => {
    const gate = {
      now: new Date("2026-01-01T00:00:00.000Z"),
      unlockAt: new Date("2026-12-31T05:00:00.000Z"),
      allowEarlyOpenForOwner: true
    };

    expect(canOpenChest({ ...gate, role: "owner" })).toBe(true);
    expect(canOpenChest({ ...gate, role: "collaborator" })).toBe(false);
    expect(canOpenChest({ ...gate, role: "owner", allowEarlyOpenForOwner: false })).toBe(false);
  });

  it("creates readable URL-safe slugs with a stable event identifier", () => {
    expect(createEventSlug("Boda de María & José", "65AABBCCDDEEFF0011223344"))
      .toBe("boda-de-maria-jose-65aabbccddeeff0011223344");
  });

  it("creates a stable general guest link scoped to its event", () => {
    const token = createGuestInviteToken("65AABBCCDDEEFF0011223344", "test-secret");

    expect(createGuestInviteToken("65AABBCCDDEEFF0011223344", "test-secret")).toBe(token);
    expect(createGuestInviteToken("65AABBCCDDEEFF0011223345", "test-secret")).not.toBe(token);
    expect(createGuestInviteToken("65AABBCCDDEEFF0011223344", "other-secret")).not.toBe(token);
    expect(createGuestPath("65AABBCCDDEEFF0011223344", token))
      .toBe(`/invite/${token}?event=65AABBCCDDEEFF0011223344`);
  });

  it("creates a separate stable bearer link for the chest", () => {
    const eventId = "65AABBCCDDEEFF0011223344";
    const token = createChestAccessToken(eventId, "test-secret");

    expect(createChestAccessToken(eventId, "test-secret")).toBe(token);
    expect(token).not.toBe(createGuestInviteToken(eventId, "test-secret"));
    expect(createChestAccessToken("65AABBCCDDEEFF0011223345", "test-secret")).not.toBe(token);
    expect(createChestPath("boda-de-prueba", token))
      .toBe(`/boda/boda-de-prueba/cofre#access=${token}`);
  });
});
