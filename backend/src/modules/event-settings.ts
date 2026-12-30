import { createHmac } from "node:crypto";

export const DEFAULT_EVENT_TIMEZONE = "America/Bogota";

export interface EventSettingsValues {
  timezone?: string | null;
  unlockAt?: Date | string | null;
  allowEarlyOpenForOwner?: boolean | null;
}

export function isValidTimeZone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export function getUnlockAt(eventDate: Date | string, timezone = DEFAULT_EVENT_TIMEZONE): Date {
  const date = eventDate instanceof Date ? eventDate : new Date(eventDate);
  if (!Number.isFinite(date.getTime())) throw new RangeError("Invalid event date");
  if (!isValidTimeZone(timezone)) throw new RangeError("Invalid event timezone");

  const dateOnly = date.toISOString().slice(0, 10);
  const midnightUtc = Date.parse(`${dateOnly}T00:00:00.000Z`);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  });

  let timestamp = midnightUtc;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = formatter.formatToParts(new Date(timestamp));
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      Number(parts.find(item => item.type === type)?.value);
    const representedAsUtc = Date.UTC(
      part("year"),
      part("month") - 1,
      part("day"),
      part("hour"),
      part("minute"),
      part("second")
    );
    timestamp = midnightUtc - (representedAsUtc - timestamp);
  }

  return new Date(timestamp);
}

export function resolveUnlockAt(
  eventDate: Date | string,
  settings?: EventSettingsValues | null
): Date {
  if (settings?.unlockAt) {
    const explicitUnlockAt = settings.unlockAt instanceof Date
      ? settings.unlockAt
      : new Date(settings.unlockAt);
    if (Number.isFinite(explicitUnlockAt.getTime())) return explicitUnlockAt;
  }
  return getUnlockAt(eventDate, settings?.timezone || DEFAULT_EVENT_TIMEZONE);
}

export function canOpenChest({
  now,
  unlockAt,
  role,
  allowEarlyOpenForOwner
}: {
  now: Date;
  unlockAt: Date;
  role: "owner" | "collaborator";
  allowEarlyOpenForOwner: boolean;
}): boolean {
  return now.getTime() >= unlockAt.getTime() ||
    (role === "owner" && allowEarlyOpenForOwner);
}

export function createEventSlug(title: string, eventId: string): string {
  const base = title
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "boda";
  return `${base}-${eventId.toLowerCase()}`;
}

export function createGuestInviteToken(eventId: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`cofre-guest-invite:${eventId}`)
    .digest("base64url");
}

export function createGuestPath(eventId: string, token: string): string {
  return `/invite/${encodeURIComponent(token)}?event=${encodeURIComponent(eventId)}`;
}

export function createChestAccessToken(eventId: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`cofre-chest-access:${eventId}`)
    .digest("base64url");
}

export function createChestPath(slug: string, accessToken: string): string {
  return `/boda/${encodeURIComponent(slug)}/cofre#access=${encodeURIComponent(accessToken)}`;
}
