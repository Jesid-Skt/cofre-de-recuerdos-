import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { motion } from "motion/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Copy,
  ExternalLink,
  Heart,
  Loader2,
  Mail,
  Plus,
  Sparkles,
  Trash2,
  UserMinus,
  UserPlus,
} from "lucide-react";
import type { EnvelopeDesign } from "@cofre/shared";
import { api, getToken, setToken } from "./api";
import { useEnvelopeStudioStore } from "./modules/envelope-studio/store/envelopeStudioStore";

const eventsQueryKey = ["admin-events"] as const;

const EnvelopePreview = lazy(
  () => import("./modules/envelope-studio/components/EnvelopePreview"),
);
const ChestCountdownGate = lazy(
  () => import("./modules/treasure-chest/ChestCountdownGate"),
);

type EventRecord = {
  _id: string;
  title: string;
  coupleNames: string;
  date: string;
  welcomeMessage: string;
  role?: "owner" | "collaborator";
  slug?: string;
  chestPath?: string;
  guestPath?: string;
  unlockAt?: string;
  settings?: {
    timezone: string;
    unlockAt?: string;
    allowEarlyOpenForOwner: boolean;
  };
};
type ChestStatus = {
  canOpen: boolean;
  unlockAt: string;
  serverTime: string;
  timezone: string;
  earlyOpenAuthorized: boolean;
};
type EnvelopeRecord = {
  _id: string;
  guestName: string;
  message?: string;
  createdAt: string;
  design: EnvelopeDesign;
  assets?: Array<{ url: string; resourceType: string }>;
};
type GuestContext = { event: EventRecord; guestName: string };
type Invitation = { id: string; guestName: string; token?: string };
type InvitationRecord = { _id: string; guestName: string; createdAt: string };
type CollaboratorRecord = { email: string; role: string };

const weddingPalette = [
  { label: "Rosa empolvado", color: "#C99A9E" },
  { label: "Salvia", color: "#8C9A84" },
  { label: "Champaña", color: "#B99A60" },
  { label: "Marfil", color: "#FAF7F2" },
  { label: "Vino suave", color: "#824852" },
  { label: "Azul noche", color: "#52677A" },
] as const;

const envelopeShapes = [
  { value: "classic-pointed", label: "Punta clásica" },
  { value: "rounded-flap", label: "Solapa redondeada" },
  { value: "baronial", label: "Baronial" },
  { value: "square", label: "Cuadrado" },
] as const;
const paperTextures = [
  { value: "smooth-cotton", label: "Algodón liso" },
  { value: "linen", label: "Lino entretejido" },
  { value: "handmade-deckle", label: "Papel artesanal" },
  { value: "pearl-shimmer", label: "Brillo perlado" },
] as const;
const ribbonStyles = [
  { value: "none", label: "Sin cinta" },
  { value: "vertical-band", label: "Banda vertical" },
  { value: "cross-wrap", label: "Cruzada" },
  { value: "velvet-bow", label: "Moño de terciopelo" },
] as const;
const sealEmblems = [
  { value: "monogram", label: "Iniciales" },
  { value: "botanical", label: "Rama botánica" },
  { value: "rings", label: "Anillos" },
  { value: "heart-crest", label: "Escudo de corazón" },
  { value: "star", label: "Estrella" },
] as const;

function StudioColorPicker({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (color: string) => void;
  disabled?: boolean;
}) {
  const inputId = useId();
  return (
    <fieldset className="studio-color-picker" disabled={disabled}>
      <legend>{label}</legend>
      <div className="studio-color-options">
        {weddingPalette.map((color) => (
          <button
            key={color.color}
            className={`studio-color-swatch ${value.toLowerCase() === color.color.toLowerCase() ? "is-selected" : ""}`}
            type="button"
            style={{ backgroundColor: color.color }}
            aria-label={`Elegir ${color.label}`}
            aria-pressed={value.toLowerCase() === color.color.toLowerCase()}
            onClick={() => onChange(color.color)}
          />
        ))}
        <label className="studio-custom-color" htmlFor={inputId}>
          <span>Personalizado</span>
          <input
            id={inputId}
            type="color"
            value={value}
            aria-label={`${label}: color personalizado`}
            onChange={(event) => onChange(event.target.value)}
          />
        </label>
      </div>
    </fieldset>
  );
}

function App() {
  const [path, setPath] = useState(window.location.pathname);
  const inviteMatch = path.match(/^\/invite\/([^/]+)$/);
  const chestByIdMatch = path.match(/^\/eventos\/([^/]+)\/cofre$/);
  const chestBySlugMatch = path.match(/^\/boda\/([^/]+)\/cofre$/);
  const [token, setAuthToken] = useState(getToken());
  const [error, setError] = useState("");
  const chestAccessToken = useMemo(
    () =>
      new URLSearchParams(window.location.hash.slice(1)).get("access") ?? "",
    [path],
  );

  useEffect(() => {
    const handlePopState = () => setPath(window.location.pathname);
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  function navigate(nextPath: string, replace = false) {
    if (replace) window.history.replaceState(null, "", nextPath);
    else window.history.pushState(null, "", nextPath);
    setPath(nextPath);
  }

  if (inviteMatch)
    return <GuestPage invitationToken={decodeURIComponent(inviteMatch[1])} />;
  if (chestBySlugMatch) {
    return (
      <Suspense
        fallback={
          <main className="chest-opening-page chest-gate-page">
            <p className="chest-gate-status">Preparando el cofre…</p>
          </main>
        }
      >
        <ChestCountdownGate
          slug={decodeURIComponent(chestBySlugMatch[1])}
          accessToken={chestAccessToken}
          onClose={(eventId) =>
            navigate(
              eventId ? `/eventos/${encodeURIComponent(eventId)}` : "/",
              true,
            )
          }
        />
      </Suspense>
    );
  }
  if (chestByIdMatch) {
    const eventId = decodeURIComponent(chestByIdMatch[1]);
    return (
      <Suspense
        fallback={
          <main className="chest-opening-page chest-gate-page">
            <p className="chest-gate-status">Preparando el cofre…</p>
          </main>
        }
      >
        <ChestCountdownGate
          eventId={eventId}
          onClose={(id) =>
            navigate(id ? `/eventos/${encodeURIComponent(id)}` : "/", true)
          }
        />
      </Suspense>
    );
  }
  if (!token)
    return (
      <Login
        onLogin={(value) => {
          setToken(value);
          setAuthToken(value);
        }}
        error={error}
        setError={setError}
      />
    );
  return (
    <Dashboard
      onLogout={() => {
        setToken(null);
        setAuthToken(null);
      }}
      onOpenChest={(chestPath) => navigate(chestPath)}
    />
  );
}

function absoluteUrl(path: string | undefined): string {
  return path ? new URL(path, window.location.origin).toString() : "";
}

function Login({
  onLogin,
  error,
  setError,
}: {
  onLogin: (token: string) => void;
  error: string;
  setError: (value: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = await api<{ token: string }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      onLogin(result.token);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "No se pudo iniciar sesión",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <div className="login-art" aria-hidden="true">
        <div className="sun" />
        <div className="envelope-art">
          <Mail size={160} strokeWidth={1.25} />
        </div>
      </div>
      <section className="login-card">
        <p className="eyebrow">UN LUGAR PARA VOLVER</p>
        <h1>
          Cofre de
          <br />
          <em>Recuerdos</em>
        </h1>
        <p className="muted">
          Administra tus eventos y vuelve a leer cada mensaje.
        </p>
        <form onSubmit={submit} className="stack-form">
          <label>
            Correo electrónico
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label>
            Contraseña
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="button primary" disabled={busy}>
            {busy ? (
              <>
                <Loader2
                  size={16}
                  strokeWidth={1.75}
                  className="story-spin"
                  aria-hidden="true"
                />
                Ingresando…
              </>
            ) : (
              "Entrar a mi espacio"
            )}
          </button>
        </form>
      </section>
    </main>
  );
}

function Dashboard({
  onLogout,
  onOpenChest,
}: {
  onLogout: () => void;
  onOpenChest: (chestPath: string) => void;
}) {
  const queryClient = useQueryClient();
  const eventsQuery = useQuery({
    queryKey: eventsQueryKey,
    queryFn: () => api<EventRecord[]>("/events"),
  });
  const events = eventsQuery.data ?? [];
  const [selected, setSelected] = useState<EventRecord | null>(null);
  const eventsLoading = eventsQuery.isPending;
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [chestStatus, setChestStatus] = useState<ChestStatus | null>(null);
  const [envelopes, setEnvelopes] = useState<EnvelopeRecord[]>([]);
  const [envelopeListLocked, setEnvelopeListLocked] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [inviteName, setInviteName] = useState("");
  const [invitations, setInvitations] = useState<InvitationRecord[]>([]);
  const [collaboratorEmail, setCollaboratorEmail] = useState("");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [collaborators, setCollaborators] = useState<CollaboratorRecord[]>([]);
  const [copyFeedback, setCopyFeedback] = useState<{
    key: string;
    status: "copied" | "error";
  } | null>(null);
  const routeEventId =
    window.location.pathname.match(/^\/eventos\/([^/]+)$/)?.[1];

  useEffect(() => {
    if (copyFeedback?.status !== "copied") return;
    const timeout = window.setTimeout(() => setCopyFeedback(null), 1800);
    return () => window.clearTimeout(timeout);
  }, [copyFeedback]);

  async function selectEvent(event: EventRecord) {
    setSelected(event);
    setEnvelopes([]);
    setInvitations([]);
    setFavorites([]);
    setCollaborators([]);
    setEnvelopeListLocked(false);
    setChestStatus(null);
    setError("");
    setDetailsLoading(true);
    try {
      const [
        envelopeResult,
        invitationResult,
        favoriteResult,
        collaboratorResult,
        chestStatusResult,
      ] = await Promise.allSettled([
        api<{ items: EnvelopeRecord[] }>(`/events/${event._id}/envelopes`),
        api<InvitationRecord[]>(`/events/${event._id}/invitations`),
        api<string[]>(`/events/${event._id}/favorites`),
        event.role === "owner"
          ? api<CollaboratorRecord[]>(`/events/${event._id}/collaborators`)
          : Promise.resolve([]),
        api<ChestStatus>(`/events/${event._id}/chest-status`),
      ]);
      const failures: string[] = [];
      if (envelopeResult.status === "fulfilled") {
        setEnvelopes(envelopeResult.value.items);
      } else {
        const message =
          envelopeResult.reason instanceof Error
            ? envelopeResult.reason.message
            : "No se pudieron cargar los sobres";
        setEnvelopeListLocked(message.includes("bloqueado"));
        failures.push(message);
      }
      if (invitationResult.status === "fulfilled")
        setInvitations(invitationResult.value);
      else
        failures.push(
          invitationResult.reason instanceof Error
            ? invitationResult.reason.message
            : "No se pudieron cargar las invitaciones",
        );
      if (favoriteResult.status === "fulfilled")
        setFavorites(favoriteResult.value);
      else
        failures.push(
          favoriteResult.reason instanceof Error
            ? favoriteResult.reason.message
            : "No se pudieron cargar los favoritos",
        );
      if (collaboratorResult.status === "fulfilled")
        setCollaborators(collaboratorResult.value);
      else
        failures.push(
          collaboratorResult.reason instanceof Error
            ? collaboratorResult.reason.message
            : "No se pudieron cargar los colaboradores",
        );
      if (chestStatusResult.status === "fulfilled")
        setChestStatus(chestStatusResult.value);
      else
        failures.push(
          chestStatusResult.reason instanceof Error
            ? chestStatusResult.reason.message
            : "No se pudo consultar el acceso al cofre",
        );
      if (failures.length) setError(failures.join(" · "));
    } finally {
      setDetailsLoading(false);
    }
  }
  useEffect(() => {
    if (!selected && routeEventId && events.length > 0) {
      const event = events.find(
        (item) => item._id === decodeURIComponent(routeEventId),
      );
      if (event) void selectEvent(event);
    }
  }, [events, routeEventId, selected]);
  async function updateEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const form = new FormData(event.currentTarget);
    try {
      const updated = await api<EventRecord>(`/events/${selected._id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: form.get("title"),
          coupleNames: form.get("coupleNames"),
          date: form.get("date"),
          welcomeMessage: form.get("welcomeMessage"),
          settings: {
            timezone: selected.settings?.timezone ?? "America/Bogota",
            allowEarlyOpenForOwner: form.get("allowEarlyOpenForOwner") === "on",
          },
        }),
      });
      setSelected({ ...selected, ...updated });
      queryClient.setQueryData<EventRecord[]>(eventsQueryKey, (current) =>
        current?.map((item) =>
          item._id === updated._id ? { ...item, ...updated } : item,
        ),
      );
      setMessage("Evento actualizado.");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No se pudo actualizar el evento",
      );
    }
  }
  async function createEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const created = await api<EventRecord>("/events", {
        method: "POST",
        body: JSON.stringify({
          title: form.get("title"),
          coupleNames: form.get("coupleNames"),
          date: form.get("date"),
          welcomeMessage: form.get("welcomeMessage"),
        }),
      });
      formElement.reset();
      queryClient.setQueryData<EventRecord[]>(eventsQueryKey, (current) =>
        [
          ...(current ?? []).filter((item) => item._id !== created._id),
          created,
        ].sort((left, right) => Date.parse(left.date) - Date.parse(right.date)),
      );
      let listRefreshFailed = false;
      try {
        await queryClient.invalidateQueries(
          { queryKey: eventsQueryKey },
          { throwOnError: true },
        );
      } catch {
        listRefreshFailed = true;
      }
      await selectEvent(created);
      if (listRefreshFailed) {
        setError((current) =>
          [
            current,
            "El evento se creó, pero no se pudo actualizar el listado. Recarga para confirmar los eventos.",
          ]
            .filter(Boolean)
            .join(" · "),
        );
        return;
      }
      setMessage(
        "Evento creado. Comparte el enlace del cofre o ábrelo para ver la cuenta regresiva.",
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "No se pudo crear el evento",
      );
    }
  }
  async function createInvitation(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    try {
      const created = await api<Invitation>(
        `/events/${selected._id}/invitations`,
        {
          method: "POST",
          body: JSON.stringify({ guestName: inviteName }),
        },
      );
      created.token = `${window.location.origin}/invite/${created.token}?event=${selected._id}`;
      setInvitation(created);
      setInvitations((current) => [
        {
          _id: created.id,
          guestName: created.guestName,
          createdAt: new Date().toISOString(),
        },
        ...current,
      ]);
      setInviteName("");
      setMessage("Invitación generada. Copia el enlace para compartirlo.");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No se pudo crear la invitación",
      );
    }
  }
  async function toggleFavorite(envelopeId: string) {
    if (!selected) return;
    try {
      const result = await api<{ favorite: boolean }>(
        `/events/${selected._id}/envelopes/${envelopeId}/favorite`,
        { method: "PATCH" },
      );
      setFavorites((current) =>
        result.favorite
          ? [...new Set([...current, envelopeId])]
          : current.filter((id) => id !== envelopeId),
      );
      setMessage("Favorito actualizado.");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No se pudo actualizar el favorito",
      );
    }
  }
  async function revokeInvitation(invitationId: string) {
    if (!selected) return;
    try {
      await api(`/events/${selected._id}/invitations/${invitationId}`, {
        method: "DELETE",
      });
      setInvitations((current) =>
        current.filter((invite) => invite._id !== invitationId),
      );
      setMessage("Invitación revocada.");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No se pudo revocar la invitación",
      );
    }
  }
  async function addCollaborator(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    try {
      await api(`/events/${selected._id}/collaborators`, {
        method: "PUT",
        body: JSON.stringify({ email: collaboratorEmail }),
      });
      setCollaborators(
        await api<CollaboratorRecord[]>(
          `/events/${selected._id}/collaborators`,
        ),
      );
      setCollaboratorEmail("");
      setMessage("Colaborador agregado al evento.");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No se pudo agregar al colaborador",
      );
    }
  }
  async function copyLink(key: string, link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopyFeedback({ key, status: "copied" });
    } catch {
      setCopyFeedback({ key, status: "error" });
    }
  }
  async function copyInvitationLink(link: string) {
    await copyLink(`invitation:${selected?._id ?? "current"}`, link);
  }
  function copyLabel(key: string, label: string): string {
    if (copyFeedback?.key !== key) return label;
    return copyFeedback.status === "copied" ? "¡Copiado!" : "No se pudo copiar";
  }
  const selectedChestUrl = absoluteUrl(selected?.chestPath);
  const selectedGuestUrl = absoluteUrl(selected?.guestPath);
  const chestCopyKey = `chest:${selected?._id ?? ""}`;
  const guestCopyKey = `guests:${selected?._id ?? ""}`;
  const chestUnlockPassed = chestStatus
    ? Date.parse(chestStatus.serverTime) >= Date.parse(chestStatus.unlockAt)
    : false;
  const chestAccessLabel = detailsLoading
    ? "Consultando acceso…"
    : !chestStatus
      ? "No se pudo consultar el acceso."
      : chestStatus.canOpen
        ? chestStatus.earlyOpenAuthorized && !chestUnlockPassed
          ? "Disponible para prueba anticipada del propietario."
          : "Disponible para abrir."
        : `Bloqueado hasta ${new Date(chestStatus.unlockAt).toLocaleString(
            "es-CO",
            {
              timeZone: chestStatus.timezone,
            },
          )}.`;
  async function removeCollaborator(email: string) {
    if (!selected) return;
    try {
      await api(`/events/${selected._id}/collaborators`, {
        method: "DELETE",
        body: JSON.stringify({ email }),
      });
      setCollaborators((current) =>
        current.filter((person) => person.email !== email),
      );
      setMessage("Colaborador retirado del evento.");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No se pudo retirar al colaborador",
      );
    }
  }

  return (
    <main className="dashboard">
      <header className="topbar">
        <a className="brand" href="/">
          Cofre <em>de Recuerdos</em>
        </a>
        <button
          className="button quiet"
          onClick={() => {
            queryClient.removeQueries({ queryKey: eventsQueryKey });
            onLogout();
          }}
        >
          Cerrar sesión
        </button>
      </header>
      <section className="dashboard-content">
        <p className="eyebrow">ESPACIO PRIVADO</p>
        <h1>{selected ? selected.coupleNames : "Tus eventos"}</h1>
        {error && <p className="notice error">{error}</p>}
        {message && <p className="notice">{message}</p>}
        {selected ? (
          <>
            <button
              className="text-button"
              onClick={() => {
                setSelected(null);
                setInvitation(null);
                window.history.pushState(null, "", "/");
              }}
            >
              <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
              Todos los eventos
            </button>
            <p className="muted">
              {selected.title} ·{" "}
              {new Date(selected.date).toLocaleDateString("es")}
            </p>
            {selected.role === "owner" && (
              <details className="panel event-settings">
                <summary>Editar detalles del evento</summary>
                <form className="event-form" onSubmit={updateEvent}>
                  <label>
                    Nombre del evento
                    <input
                      name="title"
                      defaultValue={selected.title}
                      maxLength={120}
                      required
                    />
                  </label>
                  <label>
                    Nombres de la pareja
                    <input
                      name="coupleNames"
                      defaultValue={selected.coupleNames}
                      maxLength={120}
                      required
                    />
                  </label>
                  <label>
                    Fecha
                    <input
                      type="date"
                      name="date"
                      defaultValue={selected.date.slice(0, 10)}
                      required
                    />
                  </label>
                  <label>
                    Mensaje de bienvenida
                    <textarea
                      name="welcomeMessage"
                      defaultValue={selected.welcomeMessage}
                      maxLength={1000}
                      rows={2}
                    />
                  </label>
                  <label className="early-open-toggle">
                    <input
                      type="checkbox"
                      name="allowEarlyOpenForOwner"
                      defaultChecked={
                        selected.settings?.allowEarlyOpenForOwner ?? false
                      }
                    />
                    Permitir al propietario probar el cofre antes de la fecha
                  </label>
                  <button className="button secondary">Guardar cambios</button>
                </form>
              </details>
            )}
            <section
              className="panel event-links"
              aria-labelledby="event-links-title"
            >
              <div className="event-links-heading">
                <div>
                  <p className="eyebrow">ACCESOS DIRECTOS</p>
                  <h2 id="event-links-title">Enlaces del evento</h2>
                  <p className="muted">
                    Comparte cada acceso con las personas indicadas.
                  </p>
                </div>
              </div>
              <div className="event-link-grid">
                <article className="event-link-card">
                  <p className="eyebrow">PARA LOS NOVIOS</p>
                  <h3>Cofre y cuenta regresiva</h3>
                  <p className="muted">
                    Abre el cofre y consulta los recuerdos sin iniciar sesión.
                  </p>
                  <p className="chest-link-warning" role="note">
                    Quien tenga este enlace podrá leer los recuerdos del cofre.
                    No lo compartas con nadie más.
                  </p>
                  <label htmlFor={`chest-link-${selected._id}`}>
                    Enlace del cofre
                  </label>
                  <input
                    id={`chest-link-${selected._id}`}
                    className="event-link-url"
                    readOnly
                    value={selectedChestUrl}
                    placeholder="Generando enlace…"
                    onFocus={(event) => event.currentTarget.select()}
                  />
                  <p
                    className={`event-access-status ${chestStatus?.canOpen ? "is-open" : ""}`}
                    role="status"
                  >
                    Estado de acceso: {chestAccessLabel}
                  </p>
                  <div className="event-link-actions">
                    <button
                      className="button secondary"
                      type="button"
                      disabled={!selectedChestUrl}
                      onClick={() =>
                        void copyLink(chestCopyKey, selectedChestUrl)
                      }
                    >
                      <Copy size={14} strokeWidth={1.75} aria-hidden="true" />
                      {copyLabel(chestCopyKey, "Copiar enlace")}
                    </button>
                    <button
                      className="button primary"
                      type="button"
                      disabled={!selected._id}
                      onClick={() =>
                        onOpenChest(
                          `/eventos/${encodeURIComponent(selected._id)}/cofre`,
                        )
                      }
                    >
                      Abrir
                    </button>
                  </div>
                  {copyFeedback?.key === chestCopyKey &&
                    copyFeedback.status === "error" && (
                      <p className="copy-feedback error" role="alert">
                        No se pudo copiar; selecciona el enlace y cópialo.
                      </p>
                    )}
                  {!selected.chestPath && !detailsLoading && (
                    <p className="copy-feedback error" role="alert">
                      No se pudo generar el enlace del cofre.
                    </p>
                  )}
                </article>
                <article className="event-link-card guest-link-card">
                  <p className="eyebrow">PARA INVITADOS</p>
                  <h3>Personalizar un sobre</h3>
                  <p className="muted">
                    Comparte este enlace para escribir un mensaje y agregar
                    fotos o videos.
                  </p>
                  <label htmlFor={`guest-link-${selected._id}`}>
                    Enlace para crear sobres
                  </label>
                  <input
                    id={`guest-link-${selected._id}`}
                    className="event-link-url"
                    readOnly
                    value={selectedGuestUrl}
                    placeholder="Generando enlace…"
                    onFocus={(event) => event.currentTarget.select()}
                  />
                  <div className="event-link-actions">
                    <button
                      className="button secondary"
                      type="button"
                      disabled={!selectedGuestUrl}
                      onClick={() =>
                        void copyLink(guestCopyKey, selectedGuestUrl)
                      }
                    >
                      <Copy size={14} strokeWidth={1.75} aria-hidden="true" />
                      {copyLabel(guestCopyKey, "Copiar enlace")}
                    </button>
                    <a
                      className={`button primary ${selected.guestPath ? "" : "is-disabled"}`}
                      href={selected.guestPath ?? ""}
                      aria-disabled={!selected.guestPath}
                      onClick={(event) => {
                        if (!selected.guestPath) event.preventDefault();
                      }}
                    >
                      Abrir
                    </a>
                  </div>
                  {copyFeedback?.key === guestCopyKey &&
                    copyFeedback.status === "error" && (
                      <p className="copy-feedback error" role="alert">
                        No se pudo copiar; selecciona el enlace y cópialo.
                      </p>
                    )}
                  {!selected.guestPath && !detailsLoading && (
                    <p className="copy-feedback error" role="alert">
                      No se pudo generar el enlace para invitados.
                    </p>
                  )}
                </article>
              </div>
            </section>
            <div className="admin-grid">
              <section className="panel">
                <h2>Invitar a alguien</h2>
                <form onSubmit={createInvitation} className="inline-form">
                  <input
                    aria-label="Nombre del invitado"
                    placeholder="Nombre del invitado"
                    required
                    value={inviteName}
                    onChange={(event) => setInviteName(event.target.value)}
                  />
                  <button className="button primary">Crear enlace</button>
                </form>
                {invitation?.token && (
                  <div className="invite-link">
                    <label>
                      Enlace para {invitation.guestName}
                      <input
                        readOnly
                        value={invitation.token}
                        onFocus={(event) => event.currentTarget.select()}
                      />
                    </label>
                    <button
                      className="button secondary"
                      type="button"
                      onClick={() =>
                        void copyInvitationLink(invitation.token ?? "")
                      }
                    >
                      <Copy size={14} strokeWidth={1.75} aria-hidden="true" />
                      {copyLabel(`invitation:${selected._id}`, "Copiar enlace")}
                    </button>
                    {copyFeedback?.key === `invitation:${selected._id}` &&
                      copyFeedback.status === "error" && (
                        <p className="copy-feedback error" role="alert">
                          No se pudo copiar; selecciona el enlace y cópialo.
                        </p>
                      )}
                  </div>
                )}
                <h3>Invitaciones activas</h3>
                {invitations.map((invite) => (
                  <div className="invitation-row" key={invite._id}>
                    <span>{invite.guestName}</span>
                    {selected.role === "owner" && (
                      <button
                        className="text-button"
                        onClick={() => void revokeInvitation(invite._id)}
                      >
                        <Trash2
                          size={14}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        Revocar
                      </button>
                    )}
                  </div>
                ))}
                {selected.role === "owner" && (
                  <>
                    <h3>Colaboradores</h3>
                    {collaborators.map((person) => (
                      <div className="invitation-row" key={person.email}>
                        <span>{person.email}</span>
                        <button
                          className="text-button"
                          onClick={() => void removeCollaborator(person.email)}
                        >
                          <UserMinus
                            size={14}
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          Retirar
                        </button>
                      </div>
                    ))}
                    <form onSubmit={addCollaborator} className="inline-form">
                      <input
                        type="email"
                        aria-label="Correo del colaborador"
                        placeholder="Agregar correo existente"
                        required
                        value={collaboratorEmail}
                        onChange={(event) =>
                          setCollaboratorEmail(event.target.value)
                        }
                      />
                      <button className="button secondary">
                        <UserPlus
                          size={15}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        Agregar
                      </button>
                    </form>
                  </>
                )}
              </section>
              <section className="panel">
                <h2>
                  El cofre <span className="count">{envelopes.length}</span>
                </h2>
                <button
                  className="button primary chest-admin-button"
                  type="button"
                  onClick={() =>
                    onOpenChest(
                      `/eventos/${encodeURIComponent(selected._id)}/cofre`,
                    )
                  }
                >
                  Abrir cofre en pantalla completa{" "}
                  <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                </button>
                {envelopeListLocked ? (
                  <p className="muted">
                    La lectura está bloqueada hasta{" "}
                    {selected.unlockAt
                      ? new Date(selected.unlockAt).toLocaleString("es-CO", {
                          timeZone:
                            selected.settings?.timezone ?? "America/Bogota",
                        })
                      : "la fecha del evento"}
                    .
                  </p>
                ) : envelopes.length === 0 ? (
                  <p className="muted">Aún no han llegado sobres.</p>
                ) : (
                  <div className="envelope-list">
                    {envelopes.map((envelope) => {
                      const isFavorite = favorites.includes(envelope._id);
                      return (
                        <article key={envelope._id} className="envelope-row">
                          <div className="mini-envelope" aria-hidden="true">
                            <Mail size={20} strokeWidth={1.75} />
                          </div>
                          <div className="envelope-copy">
                            <strong>{envelope.guestName}</strong>
                            <span>
                              {new Date(envelope.createdAt).toLocaleDateString(
                                "es",
                              )}
                            </span>
                          </div>
                          <button
                            className={`icon-button ${isFavorite ? "is-favorite" : ""}`}
                            title="Marcar como favorito"
                            aria-label={
                              isFavorite
                                ? `Quitar favorito a ${envelope.guestName}`
                                : `Marcar como favorito a ${envelope.guestName}`
                            }
                            aria-pressed={isFavorite}
                            onClick={() => void toggleFavorite(envelope._id)}
                          >
                            <Heart
                              size={20}
                              strokeWidth={1.75}
                              fill={isFavorite ? "currentColor" : "none"}
                              aria-hidden="true"
                            />
                          </button>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </>
        ) : (
          <>
            {eventsLoading ? (
              <p className="muted" role="status">
                Cargando eventos…
              </p>
            ) : eventsQuery.isError && events.length === 0 ? (
              <p className="notice error" role="alert">
                No se pudieron cargar los eventos:{" "}
                {eventsQuery.error instanceof Error
                  ? eventsQuery.error.message
                  : "Error desconocido"}
              </p>
            ) : events.length === 0 ? (
              <p className="muted events-empty">
                Todavía no hay eventos. Crea uno para generar sus enlaces.
              </p>
            ) : (
              <div className="event-grid">
                {events.map((event) => {
                  const eventChestUrl = absoluteUrl(event.chestPath);
                  const eventGuestUrl = absoluteUrl(event.guestPath);
                  const eventChestCopyKey = `chest:${event._id}`;
                  const eventGuestCopyKey = `guests:${event._id}`;
                  return (
                    <article className="event-card" key={event._id}>
                      <button
                        className="event-card-main"
                        type="button"
                        onClick={() => void selectEvent(event)}
                      >
                        <Sparkles
                          className="event-card-icon"
                          size={20}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <strong>{event.coupleNames}</strong>
                        <span>{event.title}</span>
                        <small>
                          {new Date(event.date).toLocaleDateString("es")}
                        </small>
                      </button>
                      <div
                        className="event-card-actions"
                        aria-label={`Accesos rápidos para ${event.coupleNames}`}
                      >
                        <button
                          className="event-card-link"
                          type="button"
                          aria-label={`Copiar enlace del cofre para ${event.coupleNames}`}
                          disabled={!eventChestUrl}
                          onClick={() =>
                            void copyLink(eventChestCopyKey, eventChestUrl)
                          }
                        >
                          <Copy
                            size={13}
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          {copyLabel(eventChestCopyKey, "Cofre")}
                        </button>
                        <button
                          className="event-card-link"
                          type="button"
                          aria-label={`Copiar enlace para invitados de ${event.coupleNames}`}
                          disabled={!eventGuestUrl}
                          onClick={() =>
                            void copyLink(eventGuestCopyKey, eventGuestUrl)
                          }
                        >
                          <Copy
                            size={13}
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          {copyLabel(eventGuestCopyKey, "Invitados")}
                        </button>
                      </div>
                      {copyFeedback &&
                        [eventChestCopyKey, eventGuestCopyKey].includes(
                          copyFeedback.key,
                        ) && (
                          <p
                            className={`event-card-feedback ${copyFeedback.status === "error" ? "error" : ""}`}
                            role={
                              copyFeedback.status === "error"
                                ? "alert"
                                : "status"
                            }
                          >
                            {copyFeedback.status === "copied"
                              ? "¡Copiado!"
                              : "No se pudo copiar. Inténtalo otra vez."}
                          </p>
                        )}
                    </article>
                  );
                })}
              </div>
            )}
            <section className="panel create-event">
              <h2>Crear un evento</h2>
              <form className="event-form" onSubmit={createEvent}>
                <label>
                  Nombre del evento
                  <input
                    name="title"
                    placeholder="Nuestra boda"
                    maxLength={120}
                    required
                  />
                </label>
                <label>
                  Nombres de la pareja
                  <input
                    name="coupleNames"
                    placeholder="Nombres configurables por evento"
                    maxLength={120}
                    required
                  />
                </label>
                <label>
                  Fecha
                  <input
                    type="date"
                    name="date"
                    defaultValue="2026-12-31"
                    required
                  />
                </label>
                <label>
                  Mensaje de bienvenida
                  <textarea name="welcomeMessage" maxLength={1000} rows={2} />
                </label>
                <button className="button primary">Guardar evento</button>
              </form>
            </section>
          </>
        )}
      </section>
    </main>
  );
}

function GuestPage({ invitationToken }: { invitationToken: string }) {
  const [context, setContext] = useState<GuestContext | null>(null);
  const [error, setError] = useState("");
  const design = useEnvelopeStudioStore((state) => state.design);
  const setShape = useEnvelopeStudioStore((state) => state.setShape);
  const setSize = useEnvelopeStudioStore((state) => state.setSize);
  const setPaperTexture = useEnvelopeStudioStore(
    (state) => state.setPaperTexture,
  );
  const setBaseColor = useEnvelopeStudioStore((state) => state.setBaseColor);
  const setInnerLinerColor = useEnvelopeStudioStore(
    (state) => state.setInnerLinerColor,
  );
  const setRibbonStyle = useEnvelopeStudioStore(
    (state) => state.setRibbonStyle,
  );
  const setRibbonColor = useEnvelopeStudioStore(
    (state) => state.setRibbonColor,
  );
  const setWaxSealEnabled = useEnvelopeStudioStore(
    (state) => state.setWaxSealEnabled,
  );
  const setWaxSealEmblem = useEnvelopeStudioStore(
    (state) => state.setWaxSealEmblem,
  );
  const setWaxSealColor = useEnvelopeStudioStore(
    (state) => state.setWaxSealColor,
  );
  const setWaxSealInitials = useEnvelopeStudioStore(
    (state) => state.setWaxSealInitials,
  );
  const [studioTab, setStudioTab] = useState<"paper" | "ribbon" | "seal">(
    "paper",
  );
  const [openingPreview, setOpeningPreview] = useState(false);
  const [letter, setLetter] = useState("");
  const [assets, setAssets] = useState<
    Array<{ id: string; url: string; resourceType: string }>
  >([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deposited, setDeposited] = useState(false);
  const [opened, setOpened] = useState(false);
  const [operationId] = useState(() => {
    const storageKey = `cofre-deposit-operation:${invitationToken}`;
    const existing = sessionStorage.getItem(storageKey);
    if (existing) return existing;
    const created = crypto.randomUUID();
    sessionStorage.setItem(storageKey, created);
    return created;
  });

  const eventId = useMemo(() => {
    const match = window.location.search.match(/[?&]event=([^&]+)/);
    return match?.[1] ?? "";
  }, []);

  useEffect(() => {
    if (!eventId) {
      setError("El enlace de invitación está incompleto.");
      return;
    }
    void api<GuestContext>(`/events/${eventId}/guest-context`, {
      invitationToken,
    })
      .then(setContext)
      .catch((reason) =>
        setError(
          reason instanceof Error ? reason.message : "Invitación inválida",
        ),
      );
  }, [eventId, invitationToken]);

  async function uploadFile(file: File) {
    if (!context || !eventId) return;
    setError("");
    try {
      const resourceType = file.type.startsWith("video/")
        ? "video"
        : file.type.startsWith("image/")
          ? "image"
          : null;
      if (
        !resourceType ||
        file.size > (resourceType === "video" ? 100 : 15) * 1024 * 1024
      ) {
        throw new Error(
          "Elige una imagen de hasta 15 MB o un video de hasta 100 MB.",
        );
      }
      const signed = await api<{
        cloudName: string;
        apiKey: string;
        signature: string;
        timestamp: number;
        publicId: string;
        type: string;
        resourceType: string;
      }>(`/events/${eventId}/uploads/sign`, {
        method: "POST",
        invitationToken,
        body: JSON.stringify({ resourceType }),
      });
      const form = new FormData();
      form.append("file", file);
      form.append("api_key", signed.apiKey);
      form.append("timestamp", String(signed.timestamp));
      form.append("public_id", signed.publicId);
      form.append("type", signed.type);
      form.append("signature", signed.signature);
      const uploadResponse = await fetch(
        `https://api.cloudinary.com/v1_1/${signed.cloudName}/${signed.resourceType}/upload`,
        {
          method: "POST",
          body: form,
        },
      );
      if (!uploadResponse.ok) throw new Error("Cloudinary rechazó el archivo.");
      const uploaded = (await uploadResponse.json()) as { public_id: string };
      const confirmed = await api<{
        id: string;
        url: string;
        resourceType: string;
      }>(`/events/${eventId}/uploads/confirm`, {
        method: "POST",
        invitationToken,
        body: JSON.stringify({ publicId: uploaded.public_id }),
      });
      setAssets((current) => [...current, confirmed]);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No se pudo subir el archivo",
      );
    }
  }

  async function uploadSelectedFiles(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    const remaining = Math.max(0, 5 - assets.length);
    if (files.length > remaining)
      setError("Puedes adjuntar hasta 5 archivos a un sobre.");
    setUploading(true);
    try {
      for (const file of files.slice(0, remaining)) await uploadFile(file);
    } finally {
      setUploading(false);
      input.value = "";
    }
  }

  async function deposit(event: FormEvent) {
    event.preventDefault();
    if (!context || !eventId) return;
    setBusy(true);
    setError("");
    try {
      await api(`/events/${eventId}/envelopes`, {
        method: "POST",
        invitationToken,
        idempotencyKey: operationId,
        body: JSON.stringify({
          operationId,
          message: letter,
          design,
          assetIds: assets.map((asset) => asset.id),
        }),
      });
      sessionStorage.removeItem(`cofre-deposit-operation:${invitationToken}`);
      setDeposited(true);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No se pudo guardar tu sobre",
      );
    } finally {
      setBusy(false);
    }
  }

  if (deposited)
    return (
      <main className="guest-page deposited-page">
        <motion.div
          className="deposited-card"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <div className={`chest ${opened ? "open" : ""}`} aria-hidden="true">
            <span>
              <Sparkles size={18} strokeWidth={1.75} />
            </span>
            <strong>
              <Heart size={20} strokeWidth={1.75} fill="currentColor" />
            </strong>
          </div>
          <p className="eyebrow">UN RECUERDO PARA SIEMPRE</p>
          <h1>
            {opened
              ? "Tu mensaje ya está en el cofre."
              : "Tu sobre llegó al cofre."}
          </h1>
          <p className="muted">
            Gracias por compartir este momento con {context?.event.coupleNames}.
          </p>
          <button className="button secondary" onClick={() => setOpened(true)}>
            {opened ? "Gracias por acompañarlos" : "Ver el cofre"}
          </button>
        </motion.div>
      </main>
    );

  return (
    <main className="guest-page">
      <header className="guest-header">
        <a className="brand" href="/">
          Cofre <em>de Recuerdos</em>
        </a>
        <span className="guest-pill">INVITADO/A ESPECIAL</span>
      </header>
      {!context ? (
        <section className="guest-welcome">
          <div className="welcome-mark" aria-hidden="true">
            <Sparkles size={36} strokeWidth={1.6} />
          </div>
          <p className="eyebrow">UNA CELEBRACIÓN, MUCHOS RECUERDOS</p>
          <h1>
            Te guardamos
            <br />
            <em>un lugar.</em>
          </h1>
          <p className="muted">{error || "Validando tu invitación…"}</p>
          {eventId && (
            <p className="muted small">Invitación de evento {eventId}</p>
          )}
        </section>
      ) : (
        <div className="guest-content">
          <section className="guest-intro">
            <p className="eyebrow">
              {new Date(context.event.date).toLocaleDateString("es", {
                dateStyle: "long",
              })}
            </p>
            <h1>{context.event.coupleNames}</h1>
            <p>
              {context.event.welcomeMessage ||
                `Hola ${context.guestName}, crea un sobre para guardar tus buenos deseos.`}
            </p>
          </section>
          <form onSubmit={deposit} className="guest-grid">
            <section className="editor-panel">
              <div className="section-heading">
                <span className="step">01</span>
                <div>
                  <h2>Diseña tu sobre</h2>
                  <p>Combina papel, cinta y un sello especial.</p>
                </div>
              </div>
              <div className="studio-preview-heading">
                <span>Vista previa en tiempo real</span>
                <button
                  type="button"
                  className="studio-preview-button"
                  aria-pressed={openingPreview}
                  onClick={() => setOpeningPreview((value) => !value)}
                >
                  {openingPreview ? "Cerrar apertura" : "Ver apertura"}
                </button>
              </div>
              <Suspense
                fallback={
                  <div
                    className="preview-canvas canvas-fallback"
                    aria-hidden="true"
                  >
                    <Mail size={48} strokeWidth={1.5} />
                  </div>
                }
              >
                <EnvelopePreview
                  design={design}
                  open={openingPreview}
                  onOpenChange={setOpeningPreview}
                />
              </Suspense>
              <div
                className="studio-tabs"
                role="tablist"
                aria-label="Personalización del sobre"
              >
                <button
                  id="studio-tab-paper"
                  type="button"
                  role="tab"
                  aria-selected={studioTab === "paper"}
                  aria-controls="studio-panel-paper"
                  onClick={() => setStudioTab("paper")}
                >
                  Papel
                </button>
                <button
                  id="studio-tab-ribbon"
                  type="button"
                  role="tab"
                  aria-selected={studioTab === "ribbon"}
                  aria-controls="studio-panel-ribbon"
                  onClick={() => setStudioTab("ribbon")}
                >
                  Cinta y moño
                </button>
                <button
                  id="studio-tab-seal"
                  type="button"
                  role="tab"
                  aria-selected={studioTab === "seal"}
                  aria-controls="studio-panel-seal"
                  onClick={() => setStudioTab("seal")}
                >
                  Sello
                </button>
              </div>
              {studioTab === "paper" && (
                <div
                  className="studio-control-panel"
                  id="studio-panel-paper"
                  role="tabpanel"
                  aria-labelledby="studio-tab-paper"
                >
                  <div className="studio-control-grid">
                    <label className="studio-field">
                      <span>Forma de la solapa</span>
                      <select
                        className="studio-select"
                        value={design.shape}
                        onChange={(event) =>
                          setShape(
                            event.target.value as EnvelopeDesign["shape"],
                          )
                        }
                      >
                        {envelopeShapes.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="studio-field">
                      <span>Tamaño</span>
                      <select
                        className="studio-select"
                        value={design.size}
                        onChange={(event) =>
                          setSize(event.target.value as EnvelopeDesign["size"])
                        }
                      >
                        <option value="compact">Compacto</option>
                        <option value="standard">Estándar</option>
                        <option value="grand">Amplio</option>
                      </select>
                    </label>
                    <label className="studio-field studio-field-wide">
                      <span>Textura del papel</span>
                      <select
                        className="studio-select"
                        value={design.paperTexture}
                        onChange={(event) =>
                          setPaperTexture(
                            event.target
                              .value as EnvelopeDesign["paperTexture"],
                          )
                        }
                      >
                        {paperTextures.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <StudioColorPicker
                    label="Color exterior"
                    value={design.baseColor}
                    onChange={setBaseColor}
                  />
                  <StudioColorPicker
                    label="Color del forro interior"
                    value={design.innerLinerColor}
                    onChange={setInnerLinerColor}
                  />
                </div>
              )}
              {studioTab === "ribbon" && (
                <div
                  className="studio-control-panel"
                  id="studio-panel-ribbon"
                  role="tabpanel"
                  aria-labelledby="studio-tab-ribbon"
                >
                  <label className="studio-field">
                    <span>Estilo de cinta</span>
                    <select
                      className="studio-select"
                      value={design.ribbon.style}
                      onChange={(event) =>
                        setRibbonStyle(
                          event.target
                            .value as EnvelopeDesign["ribbon"]["style"],
                        )
                      }
                    >
                      {ribbonStyles.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <StudioColorPicker
                    label="Color de cinta y moño"
                    value={design.ribbon.color}
                    onChange={setRibbonColor}
                    disabled={design.ribbon.style === "none"}
                  />
                </div>
              )}
              {studioTab === "seal" && (
                <div
                  className="studio-control-panel"
                  id="studio-panel-seal"
                  role="tabpanel"
                  aria-labelledby="studio-tab-seal"
                >
                  <label className="studio-check-field">
                    <input
                      type="checkbox"
                      checked={design.waxSeal.enabled}
                      onChange={(event) =>
                        setWaxSealEnabled(event.target.checked)
                      }
                    />
                    <span>Añadir sello de cera</span>
                  </label>
                  <label className="studio-field">
                    <span>Emblema</span>
                    <select
                      className="studio-select"
                      value={design.waxSeal.emblem}
                      disabled={!design.waxSeal.enabled}
                      onChange={(event) =>
                        setWaxSealEmblem(
                          event.target
                            .value as EnvelopeDesign["waxSeal"]["emblem"],
                        )
                      }
                    >
                      {sealEmblems.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {design.waxSeal.emblem === "monogram" && (
                    <label className="studio-field">
                      <span>Iniciales (hasta 6 caracteres)</span>
                      <input
                        className="studio-select"
                        type="text"
                        maxLength={6}
                        autoCapitalize="characters"
                        value={design.waxSeal.initials ?? ""}
                        disabled={!design.waxSeal.enabled}
                        onChange={(event) =>
                          setWaxSealInitials(
                            event.target.value.toLocaleUpperCase(),
                          )
                        }
                        placeholder="Ej. SL"
                      />
                    </label>
                  )}
                  <StudioColorPicker
                    label="Color del sello"
                    value={design.waxSeal.color}
                    onChange={setWaxSealColor}
                    disabled={!design.waxSeal.enabled}
                  />
                </div>
              )}
            </section>
            <section className="letter-panel">
              <div className="section-heading">
                <span className="step">02</span>
                <div>
                  <h2>Escribe tu felicitación</h2>
                  <p>Unas palabras que podrán releer siempre.</p>
                </div>
              </div>
              <label className="sr-only" htmlFor="letter">
                Tu mensaje
              </label>
              <textarea
                id="letter"
                className="letter-input"
                required
                minLength={1}
                maxLength={5000}
                value={letter}
                onChange={(event) => setLetter(event.target.value)}
                placeholder={`Queridos ${context.event.coupleNames}…`}
              />
              <div className="letter-footer">
                <span>{letter.length}/5000</span>
                <span>Con cariño, {context.guestName}</span>
              </div>
              <div className="upload-area">
                <div className="upload-dropzone relative touch-manipulation">
                  <input
                    id="cofre-upload-input"
                    type="file"
                    accept="image/*,video/*,video/quicktime"
                    multiple
                    disabled={uploading}
                    aria-label="Agregar foto o video"
                    onChange={(event) => void uploadSelectedFiles(event)}
                    className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                  />
                  <label
                    htmlFor="cofre-upload-input"
                    className="upload-button pointer-events-none"
                  >
                    <Plus size={15} strokeWidth={2} aria-hidden="true" />
                    Agregar foto o video
                  </label>
                  <span className="upload-hint pointer-events-none">
                    Imágenes hasta 15 MB · videos hasta 100 MB / 3 min
                  </span>
                </div>
                {assets.length > 0 && (
                  <div className="asset-list">
                    {assets.map((asset) => (
                      <a
                        key={asset.id}
                        href={asset.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <ExternalLink
                          size={13}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        Recuerdo adjunto · abrir
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {error && <p className="error">{error}</p>}
              <button
                className="button primary deposit-button"
                disabled={busy || uploading || !letter.trim()}
              >
                {uploading ? (
                  <>
                    <Loader2
                      size={16}
                      strokeWidth={1.75}
                      className="story-spin"
                      aria-hidden="true"
                    />
                    Subiendo recuerdos…
                  </>
                ) : busy ? (
                  <>
                    <Loader2
                      size={16}
                      strokeWidth={1.75}
                      className="story-spin"
                      aria-hidden="true"
                    />
                    Guardando en el cofre…
                  </>
                ) : (
                  <>
                    Depositar mi sobre
                    <ArrowUpRight
                      size={16}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </>
                )}
              </button>
              <p className="privacy-note">
                Tu mensaje solo estará disponible para los novios y
                colaboradores autorizados.
              </p>
            </section>
          </form>
        </div>
      )}
    </main>
  );
}

export default App;
