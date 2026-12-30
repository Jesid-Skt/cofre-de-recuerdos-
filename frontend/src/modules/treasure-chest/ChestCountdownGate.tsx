import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Clock, Lock, RefreshCw, Sparkles, Unlock } from "lucide-react";
import ChestOpeningView from "./ChestOpeningView";
import { fetchChestStatus, getServerRemainingMs } from "./treasureChestApi";
import "./treasureChest.css";

function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

export default function ChestCountdownGate({
  slug,
  eventId,
  accessToken,
  onClose
}: {
  slug?: string;
  eventId?: string;
  accessToken?: string;
  onClose: (eventId?: string) => void;
}) {
  const lookup = slug ? { slug } : { eventId: eventId ?? "" };
  const query = useQuery({
    queryKey: ["chest-status", lookup],
    queryFn: ({ signal }) => fetchChestStatus(lookup, signal, accessToken),
    enabled: Boolean(slug || eventId),
    refetchOnWindowFocus: true,
    refetchInterval: currentQuery => {
      const current = currentQuery.state.data;
      if (!current || current.canOpen) return current ? false : 3000;
      const remaining = getServerRemainingMs(current, performance.now());
      return remaining <= 60_000 ? 1000 : 15_000;
    }
  });
  const [tick, setTick] = useState(() => performance.now());

  useEffect(() => {
    const timer = window.setInterval(() => setTick(performance.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const status = query.data;
  const remainingMs = status ? getServerRemainingMs(status, tick) : Number.NaN;
  const isLocked = !status?.canOpen;

  useEffect(() => {
    if (!status || status.canOpen || !Number.isFinite(remainingMs) || remainingMs > 60_000) return;
    const timer = window.setInterval(() => {
      void query.refetch();
    }, remainingMs <= 5000 ? 1000 : 5000);
    return () => window.clearInterval(timer);
  }, [query.refetch, remainingMs <= 5000, remainingMs <= 60_000, status?.canOpen]);

  if (query.isError || (status && !Number.isFinite(remainingMs))) {
    return (
      <main className="chest-opening-page chest-gate-page">
        <section className="chest-gate-card" role="alert">
          <p className="eyebrow">
            <AlertTriangle size={14} strokeWidth={1.75} aria-hidden="true" />
            NO SE PUDO VERIFICAR EL COFRE
          </p>
          <p>
            {query.error instanceof Error
              ? query.error.message
              : "La fecha de apertura recibida no es válida."}
          </p>
          <button
            className="button secondary"
            type="button"
            onClick={() => void query.refetch()}
          >
            <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
            Reintentar
          </button>
          <button
            className="text-button"
            type="button"
            onClick={() => onClose(status?.eventId)}
          >
            Volver al evento
          </button>
        </section>
      </main>
    );
  }

  if (query.isPending || !status) {
    return (
      <main className="chest-opening-page chest-gate-page">
        <p className="chest-gate-status" role="status">
          <RefreshCw size={16} strokeWidth={1.75} className="spin" aria-hidden="true" />
          Sincronizando el cofre con el servidor…
        </p>
      </main>
    );
  }

  if (status.canOpen && !query.isFetching) {
    return (
      <ChestOpeningView
        eventId={status.eventId}
        coupleNames={status.coupleNames}
        accessToken={accessToken}
        onClose={() => onClose(status.eventId)}
      />
    );
  }

  const totalSeconds = Math.ceil(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const unlockLabel = new Intl.DateTimeFormat("es-CO", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: status.timezone
  }).format(new Date(status.unlockAt));
  const isChecking = remainingMs === 0 || (status.canOpen && query.isFetching);

  return (
    <main className="chest-opening-page chest-gate-page">
      <header className="chest-topbar">
        <div className="chest-event-heading">
          <span className="eyebrow">EL COFRE DE</span>
          <strong>{status.coupleNames || status.title}</strong>
        </div>
        <span className="chest-counter gate-envelope-count" aria-live="polite">
          <Sparkles className="counter-gem" size={15} strokeWidth={1.75} aria-hidden="true" />
          {status.totalEnvelopes} {status.totalEnvelopes === 1 ? "sobre" : "sobres"}
        </span>
      </header>

      <section className="chest-gate-content">
        <p className="eyebrow">
          {status.earlyOpenAuthorized
            ? "APERTURA ANTICIPADA AUTORIZADA"
            : "UN MOMENTO MUY ESPECIAL SE ACERCA"}
        </p>
        <div
          className={`treasure-chest-art chest-gate-art ${
            isLocked ? "chest-gate-locked" : "chest-gate-unlocked"
          }`}
          aria-hidden="true"
        >
          <div className="chest-glow" />
          <div className="chest-lid">
            <span className="chest-lid-emblem">
              <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span className="chest-lid-band" />
          </div>
          <div className="chest-base">
            <span className="chest-lock">
              {isLocked ? (
                <Lock size={14} strokeWidth={2} aria-hidden="true" />
              ) : (
                <Unlock size={14} strokeWidth={2} aria-hidden="true" />
              )}
            </span>
            <span className="chest-base-band" />
          </div>
        </div>

        <h1>
          {isLocked ? (
            <>
              Los recuerdos
              <br />
              <em>se abrirán pronto.</em>
            </>
          ) : (
            "El cofre está listo"
          )}
        </h1>
        <p className="chest-gate-date">
          <Clock size={15} strokeWidth={1.75} aria-hidden="true" />
          {isLocked
            ? `Apertura programada para ${unlockLabel}`
            : "El servidor confirmó que ya puedes abrir los sobres."}
        </p>

        {isLocked && (
          <div
            className="chest-countdown"
            role="timer"
            aria-label="Tiempo restante para abrir el cofre"
          >
            {[days, hours, minutes, seconds].map((value, index) => (
              <div
                className="countdown-unit"
                key={["días", "horas", "minutos", "segundos"][index]}
              >
                <strong>{twoDigits(value)}</strong>
                <span>{["días", "horas", "minutos", "segundos"][index]}</span>
              </div>
            ))}
          </div>
        )}

        {isChecking && (
          <p className="chest-gate-status" role="status">
            <RefreshCw size={15} strokeWidth={1.75} className="spin" aria-hidden="true" />
            00:00:00:00 · Verificando la apertura con el servidor…
          </p>
        )}

        <p className="chest-gate-note">
          {status.earlyOpenAuthorized
            ? "El propietario habilitó la apertura anticipada para este evento."
            : "La cuenta regresiva usa la hora del servidor para mantener la apertura sincronizada."}
        </p>
      </section>
    </main>
  );
}
