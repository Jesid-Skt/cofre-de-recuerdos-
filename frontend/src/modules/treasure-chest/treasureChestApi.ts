import { api } from "../../api";
import type { EnvelopeDesign } from "@cofre/shared";

export interface EnvelopeSummary {
  _id: string;
  guestName: string;
  createdAt: string;
  design: EnvelopeDesign;
}

export interface EnvelopePage {
  items: EnvelopeSummary[];
  page: number;
  limit: number;
  total: number;
}

export interface EnvelopeDetails extends EnvelopeSummary {
  message: string;
  assets: Array<{ url: string; resourceType: string }>;
}

export interface ChestStatus {
  eventId: string;
  slug: string;
  title: string;
  coupleNames: string;
  date: string;
  timezone: string;
  unlockAt: string;
  serverTime: string;
  totalEnvelopes: number;
  earlyOpenAuthorized: boolean;
  canOpen: boolean;
  receivedAt: number;
}

export function getServerRemainingMs(
  status: Pick<ChestStatus, "serverTime" | "unlockAt" | "receivedAt">,
  clientPerformanceTime: number
): number {
  const serverTimestamp = Date.parse(status.serverTime);
  const unlockTimestamp = Date.parse(status.unlockAt);
  if (!Number.isFinite(serverTimestamp) || !Number.isFinite(unlockTimestamp)) return Number.NaN;
  const elapsed = Math.max(0, clientPerformanceTime - status.receivedAt);
  return Math.max(0, unlockTimestamp - (serverTimestamp + elapsed));
}

export async function fetchChestStatus(
  lookup: { slug: string } | { eventId: string },
  signal?: AbortSignal,
  accessToken?: string
): Promise<ChestStatus> {
  const path = "slug" in lookup
    ? `/events/by-slug/${encodeURIComponent(lookup.slug)}/chest-status`
    : `/events/${encodeURIComponent(lookup.eventId)}/chest-status`;
  const status = await api<Omit<ChestStatus, "receivedAt">>(path, {
    signal,
    chestAccessToken: accessToken
  });
  return { ...status, receivedAt: performance.now() };
}

export function fetchEnvelopePage(
  eventId: string,
  page: number,
  signal?: AbortSignal,
  accessToken?: string
): Promise<EnvelopePage> {
  return api<EnvelopePage>(
    `/events/${encodeURIComponent(eventId)}/envelopes?page=${page}&limit=50`,
    { signal, chestAccessToken: accessToken }
  );
}

export function fetchEnvelopeDetails(
  eventId: string,
  envelopeId: string,
  signal?: AbortSignal,
  accessToken?: string
): Promise<EnvelopeDetails> {
  return api<EnvelopeDetails>(
    `/events/${encodeURIComponent(eventId)}/envelopes/${encodeURIComponent(envelopeId)}`,
    { signal, chestAccessToken: accessToken }
  );
}
