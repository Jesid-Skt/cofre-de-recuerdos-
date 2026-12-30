import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowRight, Heart, MailOpen, Sparkles } from "lucide-react";
import { api, getToken } from "../../api";
import EnvelopeTimelapsePlayer from "./EnvelopeTimelapsePlayer";
import TreasureChest3D from "./TreasureChest3D";
import {
  getCarouselFrontIndex,
  initialChestState,
  transitionChest,
  type ChestAction,
  type ChestMachineState
} from "./chestMachine";
import {
  fetchEnvelopeDetails,
  fetchEnvelopePage,
  type EnvelopeDetails,
  type EnvelopeSummary
} from "./treasureChestApi";
import { buildEnvelopeSlides } from "./envelopeSlides";
import "./treasureChest.css";

const phaseDurations = {
  CHEST_OPENED: 2450,
  ENVELOPE_OPENED: 3150
} as const;

function getTimedAction(phase: ChestMachineState["phase"]): keyof typeof phaseDurations | null {
  if (phase === "opening_chest") return "CHEST_OPENED";
  if (phase === "opening_envelope") return "ENVELOPE_OPENED";
  return null;
}

function envelopeSender(envelope: EnvelopeSummary): string {
  return envelope.guestName.trim() || "Un invitado especial";
}

function getEnvelopeAccentStyle(envelope: EnvelopeSummary) {
  const seed = `${envelope._id}-${envelope.guestName}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 360;
  }
  return {
    "--envelope-hue": `${hash}deg`
  } as React.CSSProperties;
}

export default function ChestOpeningView({
  eventId,
  coupleNames,
  accessToken,
  onClose
}: {
  eventId: string;
  coupleNames: string;
  accessToken?: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const reduceMotion = useReducedMotion() ?? false;
  const envelopesQuery = useInfiniteQuery({
    queryKey: ["chest-envelopes", eventId, accessToken],
    queryFn: ({ pageParam, signal }) => fetchEnvelopePage(eventId, pageParam, signal, accessToken),
    initialPageParam: 1,
    getNextPageParam: lastPage => lastPage.page * lastPage.limit < lastPage.total
      ? lastPage.page + 1
      : undefined,
    enabled: Boolean(eventId)
  });
  const envelopes = useMemo(
    () => envelopesQuery.data?.pages.flatMap(page => page.items) ?? [],
    [envelopesQuery.data]
  );
  const totalEnvelopes = envelopesQuery.data?.pages[0]?.total ?? envelopes.length;
  const canManageFavorites = Boolean(getToken());
  const [mediaReadyEnvelopeId, setMediaReadyEnvelopeId] = useState<string | null>(null);
  const envelopeOpeningStartedAt = useRef<number | null>(null);
  const [state, dispatch] = useReducer(
    (
      current: ChestMachineState,
      payload: { action: ChestAction; total: number }
    ) => transitionChest(current, payload.action, payload.total),
    initialChestState
  );
  const dispatchChest = useCallback(
    (action: ChestAction) => dispatch({ action, total: totalEnvelopes }),
    [totalEnvelopes]
  );
  const selectedEnvelope = useMemo(
    () => envelopes.find(envelope => envelope._id === state.selectedEnvelopeId),
    [envelopes, state.selectedEnvelopeId]
  );
  const detailsQuery = useQuery<EnvelopeDetails>({
    queryKey: ["chest-envelope-details", eventId, state.selectedEnvelopeId, accessToken],
    queryFn: ({ signal }) => {
      if (!state.selectedEnvelopeId) throw new Error("Selecciona un sobre antes de cargar su contenido.");
      return fetchEnvelopeDetails(eventId, state.selectedEnvelopeId, signal, accessToken);
    },
    enabled: Boolean(eventId && state.selectedEnvelopeId) &&
      (state.phase === "opening_envelope" || state.phase === "timelapse"),
    retry: 1
  });
  const favoriteMutation = useMutation({
    mutationFn: async (envelopeId: string) => api<{ favorite: boolean }>(
      `/events/${encodeURIComponent(eventId)}/envelopes/${encodeURIComponent(envelopeId)}/favorite`,
      { method: "PATCH" }
    ),
    onSuccess: (result, envelopeId) => {
      queryClient.setQueryData<string[]>(["chest-favorites", eventId], current => {
        const favorites = current ?? [];
        return result.favorite
          ? [...new Set([...favorites, envelopeId])]
          : favorites.filter(id => id !== envelopeId);
      });
    }
  });
  const favoritesQuery = useQuery({
    queryKey: ["chest-favorites", eventId],
    queryFn: () => api<string[]>(`/events/${encodeURIComponent(eventId)}/favorites`),
    enabled: Boolean(eventId && canManageFavorites)
  });
  const favoriteIds = favoritesQuery.data ?? [];
  const frontEnvelopeIndex = getCarouselFrontIndex(envelopes.length, state.carouselRotation);
  const frontEnvelope = frontEnvelopeIndex === null ? undefined : envelopes[frontEnvelopeIndex];
  const carouselStep = envelopes.length > 0 ? (Math.PI * 2) / envelopes.length : Math.PI / 6;
  const timedAction = getTimedAction(state.phase);
  const isFetchingAllPages = envelopesQuery.hasNextPage && !envelopesQuery.isFetchNextPageError;
  const allEnvelopesLoaded = !isFetchingAllPages && !envelopesQuery.isFetchNextPageError;

  useEffect(() => {
    if (
      state.phase !== "selecting_envelope" ||
      !envelopesQuery.hasNextPage ||
      envelopesQuery.isFetchingNextPage ||
      envelopesQuery.isFetchNextPageError
    ) return;
    void envelopesQuery.fetchNextPage();
  }, [
    envelopesQuery.fetchNextPage,
    envelopesQuery.hasNextPage,
    envelopesQuery.isFetchNextPageError,
    envelopesQuery.isFetchingNextPage,
    state.phase
  ]);

  useEffect(() => {
    if (state.phase !== "opening_envelope") {
      envelopeOpeningStartedAt.current = null;
      return;
    }
    envelopeOpeningStartedAt.current = performance.now();
  }, [state.phase, state.selectedEnvelopeId]);

  useEffect(() => {
    const details = detailsQuery.data;
    if (!details) {
      setMediaReadyEnvelopeId(null);
      return;
    }

    const firstMedia = buildEnvelopeSlides(details).find(
      slide => slide.type === "image" || slide.type === "video"
    );
    if (!firstMedia) {
      setMediaReadyEnvelopeId(details._id);
      return;
    }

    let cancelled = false;
    let timeout: number;
    const markReady = () => {
      if (cancelled) return;
      window.clearTimeout(timeout);
      setMediaReadyEnvelopeId(details._id);
    };
    timeout = window.setTimeout(markReady, 7000);

    if (firstMedia.type === "image") {
      const image = new Image();
      image.onload = markReady;
      image.onerror = markReady;
      image.src = firstMedia.url;
      if (image.complete) markReady();
      return () => {
        cancelled = true;
        window.clearTimeout(timeout);
        image.onload = null;
        image.onerror = null;
      };
    }

    const video = document.createElement("video");
    video.preload = "auto";
    video.addEventListener("loadeddata", markReady, { once: true });
    video.addEventListener("error", markReady, { once: true });
    video.src = firstMedia.url;
    video.load();
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [detailsQuery.data]);

  useEffect(() => {
    if (!timedAction) return;
    if (
      state.phase === "opening_envelope" &&
      (
        detailsQuery.isPending ||
        detailsQuery.isError ||
        !detailsQuery.data ||
        mediaReadyEnvelopeId !== state.selectedEnvelopeId
      )
    ) return;

    const startedAt = envelopeOpeningStartedAt.current ?? performance.now();
    const remaining = Math.max(
      0,
      phaseDurations[timedAction] - (performance.now() - startedAt)
    );
    const timer = window.setTimeout(
      () => dispatchChest(
        timedAction === "CHEST_OPENED"
          ? { type: "CHEST_OPENED" }
          : { type: "ENVELOPE_OPENED" }
      ),
      reduceMotion ? 0 : remaining
    );
    return () => window.clearTimeout(timer);
  }, [
    detailsQuery.data,
    detailsQuery.isError,
    detailsQuery.isPending,
    dispatchChest,
    mediaReadyEnvelopeId,
    reduceMotion,
    state.selectedEnvelopeId,
    state.phase,
    timedAction
  ]);

  const reviewedIds = useMemo(() => new Set(state.reviewedEnvelopeIds), [state.reviewedEnvelopeIds]);
  const initialLoadFailed = envelopesQuery.isError && !envelopesQuery.data;
  const pageError = envelopesQuery.isFetchNextPageError;
  const displayedEventName = coupleNames.trim() || "los novios";
  const serviceErrorMessage = favoriteMutation.isError
    ? favoriteMutation.error instanceof Error
      ? favoriteMutation.error.message
      : "No se pudo actualizar el favorito."
    : favoritesQuery.isError
      ? favoritesQuery.error instanceof Error
        ? favoritesQuery.error.message
        : "No se pudieron cargar los favoritos."
      : null;

  if (state.phase === "timelapse" && detailsQuery.data) {
    const sessionToken = getToken() ?? undefined;
    return (
      <main className="chest-opening-page chest-playing-page">
        <EnvelopeTimelapsePlayer
          envelope={detailsQuery.data}
          eventId={eventId}
          authToken={sessionToken}
          chestAccessToken={accessToken}
          onClose={() => dispatchChest({ type: "PLAYER_COMPLETE" })}
        />
      </main>
    );
  }

  if (initialLoadFailed) {
    return (
      <main className="chest-opening-page chest-gate-page">
        <section className="chest-gate-card" role="alert">
          <p className="eyebrow">NO SE PUDIERON CARGAR LOS SOBRES</p>
          <p>{envelopesQuery.error instanceof Error ? envelopesQuery.error.message : "Inténtalo de nuevo."}</p>
          <button className="button secondary" type="button" onClick={() => void envelopesQuery.refetch()}>
            Reintentar
          </button>
          <button className="text-button" type="button" onClick={onClose}>Volver al evento</button>
        </section>
      </main>
    );
  }

  const counterText = `${state.reviewedEnvelopeIds.length} de ${totalEnvelopes} recuerdos vistos`;
  const selectionReady = state.phase === "selecting_envelope" && allEnvelopesLoaded;
  const isFrontFavorite = frontEnvelope ? favoriteIds.includes(frontEnvelope._id) : false;
  const statusText = state.phase === "opening_chest"
    ? "La cerradura cede. El cofre está a punto de abrirse…"
    : state.phase === "opening_envelope"
      ? detailsQuery.isError
        ? "No se pudo cargar este recuerdo."
        : detailsQuery.isPending
          ? "Buscando el mensaje en el cofre…"
          : mediaReadyEnvelopeId !== state.selectedEnvelopeId
            ? "Preparando la primera fotografía o video…"
            : "El sello se desprende lentamente…"
      : state.phase === "selecting_envelope"
        ? isFetchingAllPages
          ? "Cargando todos los sobres para que puedas elegir cualquiera…"
          : pageError
            ? "No se pudieron cargar todos los sobres."
            : totalEnvelopes === 0
              ? "Todavía no hay sobres en este cofre."
              : "Giren y elijan un recuerdo."
        : "";

  return (
    <main className={`chest-opening-page chest-phase-${state.phase}`}>
      <header className="chest-topbar chest-topbar--floating">
        <button className="button quiet" type="button" onClick={onClose}>
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          Volver al evento
        </button>
        <div className="chest-event-heading">
          <span className="eyebrow">EL COFRE DE</span>
          <strong>{displayedEventName}</strong>
        </div>
        <span className="chest-counter" aria-live="polite">
          <Sparkles className="counter-gem" size={15} strokeWidth={1.75} aria-hidden="true" />
          {counterText}
        </span>
      </header>

      <section className="chest-main-content chest-main-content--canvas-first">
        {state.phase !== "closed" && statusText && (
          <p className="chest-state-label chest-state-label--floating" role="status" aria-live="polite">
            {statusText}
          </p>
        )}

        <div className={`chest-stage chest-stage-${state.phase}`}>
          <TreasureChest3D
            phase={state.phase === "timelapse" ? "selecting_envelope" : state.phase}
            envelopes={envelopes}
            carouselRotation={state.carouselRotation}
            reviewedEnvelopeIds={state.reviewedEnvelopeIds}
            selectedEnvelopeId={state.selectedEnvelopeId ?? undefined}
            onOpen={state.phase === "closed" && !envelopesQuery.isPending
              ? () => dispatchChest({ type: "OPEN_CHEST" })
              : undefined}
            onSelectEnvelope={envelopeId => dispatchChest({ type: "SELECT_ENVELOPE", envelopeId })}
            onRotateCarousel={deltaRadians => dispatchChest({ type: "ROTATE_CAROUSEL", deltaRadians })}
          />
        </div>

        {state.phase === "closed" && (
          <div className="chest-closed-prompt chest-closed-prompt--dock">
            <p className="eyebrow">UN TESORO DE RECUERDOS</p>
            <h1>Un mensaje de cariño <em>espera por ustedes.</em></h1>
            <p>
              {envelopesQuery.isPending
                ? "Contando los sobres del evento…"
                : totalEnvelopes > 0
                  ? `Hay ${totalEnvelopes} ${totalEnvelopes === 1 ? "sobre esperando" : "sobres esperando"} ser descubiertos.`
                  : "Cuando lleguen los primeros sobres, estarán aquí para abrirlos juntos."}
            </p>
          </div>
        )}

        {state.phase === "opening_chest" && (
          <p className="chest-opening-caption chest-opening-caption--floating" role="status">
            Un instante más…
          </p>
        )}

        {selectionReady && (
          <motion.section
            className="chest-dock"
            initial={reduceMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }}
            aria-label="Controles de selección del cofre"
          >
            {envelopes.length === 0 ? (
              <div className="chest-dock-empty">
                <Sparkles size={18} strokeWidth={1.75} aria-hidden="true" />
                <strong>El cofre espera sus primeros recuerdos</strong>
                <span>Los sobres enviados por sus invitados aparecerán aquí.</span>
              </div>
            ) : (
              <div className="chest-dock-bar">
                <button
                  className="button quiet chest-dock-nav"
                  type="button"
                  onClick={() => dispatchChest({ type: "ROTATE_CAROUSEL", deltaRadians: carouselStep })}
                  aria-label="Girar al sobre anterior"
                >
                  <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
                </button>

                <div className="chest-dock-meta" aria-live="polite">
                  <strong>{frontEnvelope ? envelopeSender(frontEnvelope) : "Elige un sobre"}</strong>
                  {frontEnvelope && (
                    <span>
                      {(frontEnvelopeIndex ?? 0) + 1}/{envelopes.length}
                      {" · "}
                      {new Date(frontEnvelope.createdAt).toLocaleDateString("es-CO", { dateStyle: "medium" })}
                      {reviewedIds.has(frontEnvelope._id) ? " · Visto" : ""}
                    </span>
                  )}
                </div>

                {frontEnvelope && (
                  <div className="chest-dock-actions">
                    <button
                      className="button primary chest-dock-open"
                      type="button"
                      onClick={() => dispatchChest({ type: "SELECT_ENVELOPE", envelopeId: frontEnvelope._id })}
                      aria-label={`Abrir el sobre de ${envelopeSender(frontEnvelope)}`}
                    >
                      <MailOpen size={16} strokeWidth={1.75} aria-hidden="true" />
                      Abrir
                    </button>
                    <button
                      className={`button quiet chest-dock-fav ${isFrontFavorite ? "favorite-active" : ""}`}
                      type="button"
                      disabled={favoriteMutation.isPending || !canManageFavorites}
                      onClick={() => favoriteMutation.mutate(frontEnvelope._id)}
                      title={canManageFavorites ? "Marcar como favorito" : "Inicia sesión como colaborador para marcar favoritos"}
                      aria-label="Marcar como favorito"
                      aria-pressed={isFrontFavorite}
                    >
                      <Heart
                        size={18}
                        strokeWidth={1.75}
                        fill={isFrontFavorite ? "currentColor" : "none"}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                )}

                <button
                  className="button quiet chest-dock-nav"
                  type="button"
                  onClick={() => dispatchChest({ type: "ROTATE_CAROUSEL", deltaRadians: -carouselStep })}
                  aria-label="Girar al siguiente sobre"
                >
                  <ArrowRight size={18} strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            )}
          </motion.section>
        )}

        {state.phase === "selecting_envelope" && !allEnvelopesLoaded && !pageError && (
          <div className="chest-toast" role="status">Cargando sobres…</div>
        )}
        {pageError && state.phase === "selecting_envelope" && (
          <div className="chest-toast chest-toast--error" role="alert">
            <span>No se cargaron todos los sobres.</span>
            <button className="button secondary" type="button" onClick={() => void envelopesQuery.fetchNextPage()}>
              Reintentar
            </button>
          </div>
        )}
        {serviceErrorMessage && (
          <div className="chest-toast chest-toast--error" role="alert">
            {serviceErrorMessage}
          </div>
        )}

        <AnimatePresence>
          {state.phase === "opening_envelope" && (
            <motion.section
              className="chest-envelope-opening"
              initial={reduceMotion ? false : { opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.98 }}
              transition={{ duration: reduceMotion ? 0 : 0.65, ease: [0.22, 1, 0.36, 1] }}
              aria-label="Apertura del sobre seleccionado"
            >
              {selectedEnvelope && (
                <div
                  className="chest-opening-envelope-art"
                  style={getEnvelopeAccentStyle(selectedEnvelope)}
                  aria-hidden="true"
                >
                  <span className="chest-opening-envelope-flap" />
                  <span className="chest-opening-envelope-seal">
                    <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                </div>
              )}
              {selectedEnvelope && <h2>{envelopeSender(selectedEnvelope)}</h2>}
              <p>{detailsQuery.isError ? "No se pudo cargar este sobre." : "Abriendo su mensaje con cariño…"}</p>
              {detailsQuery.isError && (
                <div className="chest-detail-error" role="alert">
                  <button className="button secondary" type="button" onClick={() => void detailsQuery.refetch()}>
                    Reintentar
                  </button>
                  <button className="text-button" type="button" onClick={() => dispatchChest({ type: "BACK_TO_SELECTION" })}>
                    Volver a los sobres
                  </button>
                </div>
              )}
            </motion.section>
          )}
        </AnimatePresence>
      </section>
    </main>
  );
}
