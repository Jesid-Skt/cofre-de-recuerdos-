import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  Loader2,
  Pause,
  Play,
  Sparkles,
  X,
} from "lucide-react";
import {
  buildEnvelopeSlides,
  type EnvelopeStory,
  type EnvelopeSlide,
} from "./envelopeSlides";

const SLIDE_DURATION: Record<"intro" | "text" | "image", number> = {
  intro: 4200,
  text: 7000,
  image: 6500,
};

function slideDuration(slide: EnvelopeSlide): number {
  return slide.type === "video" ? 0 : SLIDE_DURATION[slide.type];
}

function sanitizeFilenamePart(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-+|-+$/g, "") || "invitado"
  );
}

interface EnvelopeTimelapsePlayerProps {
  envelope: EnvelopeStory & { _id?: string; eventId?: string };
  onClose: () => void;
  eventId?: string;
  downloadUrl?: string;
  authToken?: string;
  chestAccessToken?: string;
}

export default function EnvelopeTimelapsePlayer({
  envelope,
  onClose,
  eventId,
  downloadUrl,
  authToken,
  chestAccessToken,
}: EnvelopeTimelapsePlayerProps) {
  const slides = useMemo(() => buildEnvelopeSlides(envelope), [envelope]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [videoProgress, setVideoProgress] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const elapsedRef = useRef(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const reduceMotion = useReducedMotion() ?? false;
  const activeSlide = slides[activeIndex];
  const duration = activeSlide ? slideDuration(activeSlide) : 0;

  const advance = useCallback(() => {
    elapsedRef.current = 0;
    setElapsed(0);
    setVideoProgress(0);
    if (activeIndex >= slides.length - 1) {
      onClose();
      return;
    }
    setActiveIndex((index) => index + 1);
  }, [activeIndex, onClose, slides.length]);

  const goBack = useCallback(() => {
    if (activeIndex === 0) return;
    elapsedRef.current = 0;
    setElapsed(0);
    setVideoProgress(0);
    setActiveIndex((index) => index - 1);
  }, [activeIndex]);

  useEffect(() => {
    if (!activeSlide || activeSlide.type === "video" || paused || downloading)
      return;

    const startedAt = Date.now();
    const previousElapsed = elapsedRef.current;
    const timer = window.setInterval(() => {
      const nextElapsed = Math.min(
        previousElapsed + Date.now() - startedAt,
        duration,
      );
      elapsedRef.current = nextElapsed;
      setElapsed(nextElapsed);
      if (nextElapsed >= duration) {
        window.clearInterval(timer);
        advance();
      }
    }, 60);

    return () => window.clearInterval(timer);
  }, [activeIndex, activeSlide, advance, downloading, duration, paused]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (paused || downloading) {
      video.pause();
      return;
    }
    void video.play().catch(() => setPaused(true));
  }, [activeIndex, downloading, paused]);

  const resolvedDownloadUrl = useMemo(() => {
    if (downloadUrl) return downloadUrl;
    const resolvedEventId = eventId ?? envelope.eventId;
    const envelopeId = envelope._id;
    if (resolvedEventId && envelopeId) {
      return `/api/v1/events/${encodeURIComponent(resolvedEventId)}/envelopes/${encodeURIComponent(envelopeId)}/timelapse.mp4`;
    }

    return null;
  }, [downloadUrl, envelope._id, envelope.eventId, eventId]);

  const handleDownloadMp4 = useCallback(async () => {
    if (downloading) return;
    if (!resolvedDownloadUrl) {
      setDownloadError(
        "La exportación MP4 aún no está configurada para este sobre.",
      );
      return;
    }

    setDownloading(true);
    setDownloadError(null);
    const wasPaused = paused;
    setPaused(true);

    try {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      if (chestAccessToken) headers["X-Chest-Access-Token"] = chestAccessToken;

      const response = await fetch(resolvedDownloadUrl, {
        method: "GET",
        headers,
        credentials: "include",
        cache: "no-store",
      });

      const contentType = (
        response.headers.get("content-type") ?? ""
      ).toLowerCase();

      if (!response.ok) {
        let detail = "";
        try {
          const rawText = await response.text();
          if (rawText) {
            const parsed = JSON.parse(rawText) as {
              error?: string;
              message?: string;
            };
            detail = parsed.error || parsed.message || rawText.slice(0, 160);
          }
        } catch {
          // Ignorar error de parseo si no es JSON
        }
        throw new Error(
          detail
            ? `No se pudo generar el MP4 (${response.status}): ${detail}`
            : `No se pudo generar el MP4 (${response.status}).`,
        );
      }

      if (!contentType.includes("video/mp4")) {
        throw new Error(
          "El servidor no devolvió un video MP4 válido (revisa que exista la ruta de exportación y el proxy /api).",
        );
      }

      const blob = await response.blob();
      if (blob.size < 1024) {
        throw new Error("El archivo MP4 recibido está vacío o incompleto.");
      }

      const headerBytes = new Uint8Array(
        await blob.slice(0, 16).arrayBuffer(),
      );
      const headerAscii = String.fromCharCode(...headerBytes);
      if (!headerAscii.includes("ftyp")) {
        throw new Error(
          "El archivo descargado no tiene cabecera MP4 válida.",
        );
      }

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      const guestSlug = sanitizeFilenamePart(envelope.guestName || "invitado");
      anchor.href = objectUrl;
      anchor.download = `timelapse-${guestSlug}.mp4`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch (error) {
      setDownloadError(
        error instanceof Error
          ? error.message
          : "Error al descargar el video MP4.",
      );
    } finally {
      setDownloading(false);
      if (!wasPaused) setPaused(false);
    }
  }, [
    authToken,
    chestAccessToken,
    downloading,
    envelope.guestName,
    paused,
    resolvedDownloadUrl,
  ]);

  if (!activeSlide) return null;

  const progress =
    activeSlide.type === "video"
      ? videoProgress
      : duration > 0
        ? Math.min(elapsed / duration, 1)
        : 0;
  const entrance = reduceMotion ? false : { opacity: 0, y: 12, scale: 0.99 };

  return (
    <section className="story-player" aria-label="Reproductor de recuerdos">
      <div
        className="story-progress"
        aria-label={`Escena ${activeIndex + 1} de ${slides.length}`}
      >
        {slides.map((slide, index) => (
          <div className="story-progress-track" key={`${slide.type}-${index}`}>
            <span
              className="story-progress-fill"
              style={{
                width:
                  index < activeIndex
                    ? "100%"
                    : index === activeIndex
                      ? `${progress * 100}%`
                      : "0%",
              }}
            />
          </div>
        ))}
      </div>

      <header className="story-toolbar">
        <div className="story-sender">
          <span className="story-avatar" aria-hidden="true">
            <Sparkles size={16} strokeWidth={1.75} />
          </span>
          <div>
            <strong>{envelope.guestName}</strong>
            <span>
              {new Date(envelope.createdAt).toLocaleDateString("es", {
                dateStyle: "medium",
              })}
            </span>
          </div>
        </div>
        <div className="story-toolbar-actions">
          <button
            className="button secondary story-download-button"
            type="button"
            onClick={() => void handleDownloadMp4()}
            disabled={downloading}
            aria-busy={downloading}
          >
            {downloading ? (
              <>
                <Loader2
                  size={15}
                  strokeWidth={1.75}
                  className="story-spin"
                  aria-hidden="true"
                />
                Generando MP4…
              </>
            ) : (
              <>
                <Download size={15} strokeWidth={1.75} aria-hidden="true" />
                MP4
              </>
            )}
          </button>
          <button
            className="story-icon-button"
            type="button"
            onClick={onClose}
            aria-label="Cerrar sobre"
          >
            <X size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </header>

      {downloadError && (
        <div className="story-export-banner" role="alert">
          <span>{downloadError}</span>
          <button
            type="button"
            onClick={() => setDownloadError(null)}
            aria-label="Cerrar aviso"
          >
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="story-stage">
        <AnimatePresence mode="wait">
          <motion.div
            className={`story-slide story-slide-${activeSlide.type}`}
            key={`${activeSlide.type}-${activeIndex}`}
            initial={entrance}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
            transition={{
              duration: reduceMotion ? 0 : 0.75,
              ease: [0.16, 1, 0.3, 1],
            }}
          >
            {activeSlide.type === "intro" && (
              <div className="story-intro">
                <span className="story-sparkle" aria-hidden="true">
                  <Sparkles size={28} strokeWidth={1.6} />
                </span>
                <p className="eyebrow">UN RECUERDO PARA SIEMPRE</p>
                <h2>
                  Con cariño,
                  <br />
                  <em>{activeSlide.sender}</em>
                </h2>
                <p>
                  {new Date(activeSlide.createdAt).toLocaleDateString("es", {
                    dateStyle: "long",
                  })}
                </p>
              </div>
            )}
            {activeSlide.type === "text" && (
              <blockquote className="story-letter">
                {activeSlide.message}
              </blockquote>
            )}
            {activeSlide.type === "image" && (
              <img
                className={`story-media story-image ${reduceMotion ? "" : "ken-burns"} ${paused || downloading ? "motion-paused" : ""}`}
                src={activeSlide.url}
                alt={`Fotografía compartida por ${envelope.guestName}`}
                decoding="async"
                fetchPriority="high"
              />
            )}
            {activeSlide.type === "video" && (
              <video
                className="story-media"
                ref={videoRef}
                key={activeSlide.url}
                src={activeSlide.url}
                autoPlay
                playsInline
                controls
                preload="auto"
                onTimeUpdate={(event) => {
                  const video = event.currentTarget;
                  if (video.duration > 0)
                    setVideoProgress(video.currentTime / video.duration);
                }}
                onEnded={advance}
              />
            )}
          </motion.div>
        </AnimatePresence>

        <button
          className="story-touch-zone story-touch-prev"
          type="button"
          onClick={goBack}
          aria-label="Escena anterior"
        />
        <button
          className="story-touch-zone story-touch-next"
          type="button"
          onClick={advance}
          aria-label="Siguiente escena"
        />
      </div>

      <footer className="story-controls">
        <button
          className="button secondary story-control-button"
          type="button"
          onClick={() => setPaused((value) => !value)}
        >
          {paused ? (
            <>
              <Play size={15} strokeWidth={1.75} aria-hidden="true" />
              Reanudar
            </>
          ) : (
            <>
              <Pause size={15} strokeWidth={1.75} aria-hidden="true" />
              Pausar
            </>
          )}
        </button>
        <span className="story-hint">Toca los lados para avanzar o volver</span>
        <button
          className="button quiet story-control-button"
          type="button"
          onClick={onClose}
        >
          Volver al cofre
        </button>
      </footer>
    </section>
  );
}
