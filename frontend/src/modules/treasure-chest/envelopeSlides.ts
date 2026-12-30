export interface StoryAsset {
  url: string;
  resourceType: string;
}

export interface EnvelopeStory {
  guestName: string;
  createdAt: string;
  message: string;
  assets?: StoryAsset[];
}

export type EnvelopeSlide =
  | { type: "intro"; sender: string; createdAt: string }
  | { type: "text"; message: string }
  | { type: "image"; url: string }
  | { type: "video"; url: string };

export function buildEnvelopeSlides(envelope: EnvelopeStory): EnvelopeSlide[] {
  const slides: EnvelopeSlide[] = [
    { type: "intro", sender: envelope.guestName, createdAt: envelope.createdAt }
  ];

  if (envelope.message.trim()) {
    slides.push({ type: "text", message: envelope.message.trim() });
  }

  for (const asset of envelope.assets ?? []) {
    if (!asset.url) continue;
    if (asset.resourceType.toLowerCase() === "image") {
      slides.push({ type: "image", url: asset.url });
    } else if (asset.resourceType.toLowerCase() === "video") {
      slides.push({ type: "video", url: asset.url });
    }
  }

  return slides;
}
