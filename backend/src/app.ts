import { randomBytes, createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import bcrypt from "bcryptjs";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import { resolveFfmpegBinary } from "./utils/ffmpeg-bin.js";
import helmet from "helmet";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { v2 as cloudinary } from "cloudinary";
import { envelopeDesignSchema } from "@cofre/shared";
import { env, cloudinaryConfigured } from "./config/env.js";
import {
  Envelope, Event, Favorite, Guest, Invitation, MediaAsset, User
} from "./modules/models.js";
import {
  asyncRoute, authenticate, authenticateIfProvided, errorHandler, HttpError, requireChestAccess,
  requireEventRole, requireInvitation, routeParam
} from "./middleware/http.js";
import {
  canOpenChest,
  createChestAccessToken,
  createChestPath,
  createGuestInviteToken,
  createGuestPath,
  createEventSlug,
  DEFAULT_EVENT_TIMEZONE,
  getUnlockAt,
  isValidTimeZone,
  resolveUnlockAt
} from "./modules/event-settings.js";

if (cloudinaryConfigured) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true
  });
}

const allowedOrigins = Array.from(
  new Set(
    [
      env.FRONTEND_ORIGIN,
      ...(process.env.CORS_ORIGINS ?? "").split(",")
    ]
      .map(origin => origin.trim())
      .filter(Boolean)
  )
);

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(new HttpError(403, "Origen no permitido por CORS"));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key", "X-Invitation-Token", "X-Chest-Access-Token"]
}));
app.use(express.json({ limit: "256kb" }));
app.use((req, _res, next) => {
  req.body ??= {};
  next();
});

app.get("/health", (_req, res) => res.status(200).json({ status: "ok" }));

const api = express.Router();
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
const guestWriteLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
const eventSettingsSchema = z.object({
  timezone: z.string().trim().min(1).max(64)
    .refine(isValidTimeZone, "La zona horaria no es válida")
    .default(DEFAULT_EVENT_TIMEZONE),
  unlockAt: z.string().datetime({ offset: true }).optional(),
  allowEarlyOpenForOwner: z.boolean().default(false)
}).strict();
const eventSettingsUpdateSchema = z.object({
  timezone: z.string().trim().min(1).max(64)
    .refine(isValidTimeZone, "La zona horaria no es válida")
    .optional(),
  unlockAt: z.string().datetime({ offset: true }).optional(),
  allowEarlyOpenForOwner: z.boolean().optional()
}).strict();
const eventSchema = z.object({
  title: z.string().trim().min(1).max(120),
  coupleNames: z.string().trim().min(1).max(120),
  date: z.coerce.date(),
  welcomeMessage: z.string().max(1000).default(""),
  settings: eventSettingsSchema.optional()
}).strict();
const eventUpdateSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  coupleNames: z.string().trim().min(1).max(120).optional(),
  date: z.coerce.date().optional(),
  welcomeMessage: z.string().max(1000).optional(),
  settings: eventSettingsUpdateSchema.optional()
}).strict().refine(value => Object.keys(value).length > 0);
const invitationSchema = z.object({ guestName: z.string().trim().min(1).max(120) }).strict();
const collaboratorSchema = z.object({ email: z.string().trim().email().max(254) }).strict();
const envelopeSubmissionSchema = z.object({
  operationId: z.string().trim().regex(/^[\w-]{8,100}$/),
  message: z.string().trim().min(1).max(5000),
  design: envelopeDesignSchema,
  assetIds: z.array(z.string().regex(/^[\da-f]{24}$/i)).max(5)
    .refine(ids => new Set(ids).size === ids.length, "Los archivos adjuntos deben ser únicos")
    .default([])
}).strict();
const uploadSchema = z.object({ resourceType: z.enum(["image", "video"]) }).strict();
api.get("/health", (_req, res) => res.json({ status: "ok" }));

function serializedEvent<T extends {
  _id: unknown;
  slug?: string | null;
  title: string;
  date: Date;
  settings?: {
    timezone?: string | null;
    unlockAt?: Date | string | null;
    allowEarlyOpenForOwner?: boolean | null;
  } | null;
  guestInviteTokenHash?: string | null;
  guestInviteGuestId?: unknown;
  chestAccessTokenHash?: string | null;
}>(event: T) {
  const unlockAt = resolveUnlockAt(event.date, event.settings);
  const slug = event.slug ?? createEventSlug(event.title, String(event._id));
  const {
    guestInviteTokenHash: _guestTokenHash,
    guestInviteGuestId: _guestId,
    chestAccessTokenHash: _chestTokenHash,
    ...publicEvent
  } = event;
  void _guestTokenHash;
  void _guestId;
  void _chestTokenHash;
  return {
    ...publicEvent,
    slug,
    settings: {
      ...event.settings,
      timezone: event.settings?.timezone || DEFAULT_EVENT_TIMEZONE,
      unlockAt,
      allowEarlyOpenForOwner: Boolean(event.settings?.allowEarlyOpenForOwner)
    },
    chestPath: createChestPath(slug, createChestAccessToken(String(event._id), env.JWT_SECRET)),
    guestPath: createGuestPath(
      String(event._id),
      createGuestInviteToken(String(event._id), env.JWT_SECRET)
    ),
    unlockAt: unlockAt.toISOString()
  };
}

async function ensureGeneralGuest(eventId: string) {
  try {
    const guest = await Guest.findOneAndUpdate(
      { eventId, isGeneralInvite: true },
      { $setOnInsert: { eventId, name: "Invitado/a", isGeneralInvite: true } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    if (guest) return guest;
  } catch (error) {
    if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) {
      throw error;
    }
  }

  const guest = await Guest.findOne({ eventId, isGeneralInvite: true }).select("_id").lean();
  if (!guest) throw new Error("No se pudo preparar el acceso general de invitados");
  return guest;
}

async function ensureEventSettings<T extends {
  _id: unknown;
  title: string;
  date: Date;
  slug?: string | null;
  settings?: {
    timezone?: string | null;
    unlockAt?: Date | string | null;
    allowEarlyOpenForOwner?: boolean | null;
  } | null;
  guestInviteTokenHash?: string | null;
  guestInviteGuestId?: unknown;
  chestAccessTokenHash?: string | null;
}>(event: T) {
  const slug = event.slug ?? createEventSlug(event.title, String(event._id));
  const timezone = event.settings?.timezone || DEFAULT_EVENT_TIMEZONE;
  const unlockAt = resolveUnlockAt(event.date, event.settings);
  const allowEarlyOpenForOwner = Boolean(event.settings?.allowEarlyOpenForOwner);
  const guestInviteToken = createGuestInviteToken(String(event._id), env.JWT_SECRET);
  const guestInviteTokenHash = createHash("sha256").update(guestInviteToken).digest("hex");
  const chestAccessToken = createChestAccessToken(String(event._id), env.JWT_SECRET);
  const chestAccessTokenHash = createHash("sha256").update(chestAccessToken).digest("hex");
  const guestInviteGuestId = event.guestInviteGuestId ??
    (await ensureGeneralGuest(String(event._id)))._id;
  if (
    event.slug !== slug ||
    event.settings?.timezone !== timezone ||
    !event.settings?.unlockAt ||
    typeof event.settings?.allowEarlyOpenForOwner !== "boolean" ||
    event.guestInviteTokenHash !== guestInviteTokenHash ||
    String(event.guestInviteGuestId ?? "") !== String(guestInviteGuestId) ||
    event.chestAccessTokenHash !== chestAccessTokenHash
  ) {
    await Event.updateOne({ _id: event._id }, {
      $set: {
        slug,
        "settings.timezone": timezone,
        "settings.unlockAt": unlockAt,
        "settings.allowEarlyOpenForOwner": allowEarlyOpenForOwner,
        guestInviteTokenHash,
        guestInviteGuestId,
        chestAccessTokenHash
      }
    });
  }
  return {
    ...event,
    slug,
    settings: { timezone, unlockAt, allowEarlyOpenForOwner },
    guestInviteTokenHash,
    guestInviteGuestId,
    chestAccessTokenHash
  };
}

async function assertChestUnlocked(req: express.Request, eventId: string): Promise<void> {
  if (!req.eventRole) throw new HttpError(403, "No tienes acceso a este cofre");
  const event = await Event.findById(eventId).select("date settings").lean();
  if (!event) throw new HttpError(404, "Evento no encontrado");

  const serverTime = new Date();
  const unlockAt = resolveUnlockAt(event.date, event.settings);
  const allowEarlyOpenForOwner = Boolean(event.settings?.allowEarlyOpenForOwner);
  if (!canOpenChest({
    now: serverTime,
    unlockAt,
    role: req.eventRole,
    allowEarlyOpenForOwner
  })) {
    throw new HttpError(423, "El cofre todavía está bloqueado", {
      unlockAt: unlockAt.toISOString(),
      serverTime: serverTime.toISOString()
    });
  }
}

async function chestStatus(
  event: {
    _id: unknown;
    slug?: string | null;
    title: string;
    coupleNames: string;
    date: Date;
    settings?: {
      timezone?: string | null;
      unlockAt?: Date | string | null;
      allowEarlyOpenForOwner?: boolean | null;
    } | null;
  },
  role: "owner" | "collaborator"
) {
  const totalEnvelopes = await Envelope.countDocuments({ eventId: String(event._id) });
  const serverTime = new Date();
  const timezone = event.settings?.timezone || DEFAULT_EVENT_TIMEZONE;
  const unlockAt = resolveUnlockAt(event.date, event.settings);
  const allowEarlyOpenForOwner = Boolean(event.settings?.allowEarlyOpenForOwner);
  return {
    eventId: String(event._id),
    slug: event.slug,
    title: event.title,
    coupleNames: event.coupleNames,
    date: event.date.toISOString(),
    timezone,
    unlockAt: unlockAt.toISOString(),
    serverTime: serverTime.toISOString(),
    totalEnvelopes,
    earlyOpenAuthorized: role === "owner" && allowEarlyOpenForOwner,
    canOpen: canOpenChest({ now: serverTime, unlockAt, role, allowEarlyOpenForOwner })
  };
}

api.post("/auth/login", loginLimiter, asyncRoute(async (req, res) => {
  const email = String(req.body.email ?? "").trim().toLowerCase();
  const password = String(req.body.password ?? "");
  const user = await User.findOne({ email });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new HttpError(401, "Correo o contraseña incorrectos");
  }
  const token = jwt.sign({ email: user.email }, env.JWT_SECRET, { subject: String(user._id), expiresIn: "8h" });
  res.json({ token, user: { id: String(user._id), email: user.email } });
}));

api.get("/events", authenticate, asyncRoute(async (req, res) => {
  const user = await User.findById(req.authUser!.id).select("memberships").lean();
  const memberships = user?.memberships ?? [];
  const events = await Event.find({ _id: { $in: memberships.map((membership: { eventId: unknown }) => membership.eventId) } })
    .sort({ date: 1 })
    .select("+guestInviteTokenHash +chestAccessTokenHash")
    .lean();
  const normalizedEvents = await Promise.all(events.map(ensureEventSettings));
  res.json(normalizedEvents.map(event => serializedEvent({
    ...event,
    role: memberships.find((membership: { eventId: unknown }) => String(membership.eventId) === String(event._id))?.role
  })));
}));

api.post("/events", authenticate, asyncRoute(async (req, res) => {
  const input = eventSchema.parse(req.body);
  const settings = input.settings ?? {
    timezone: DEFAULT_EVENT_TIMEZONE,
    allowEarlyOpenForOwner: false
  };
  const unlockAt = settings.unlockAt
    ? new Date(settings.unlockAt)
    : getUnlockAt(input.date, settings.timezone);
  const event = new Event({
    title: input.title,
    coupleNames: input.coupleNames,
    date: input.date,
    welcomeMessage: input.welcomeMessage,
    settings: { ...settings, timezone: settings.timezone, unlockAt },
    createdBy: req.authUser!.id
  });
  event.slug = createEventSlug(input.title, String(event._id));
  await event.save();
  await User.updateOne({ _id: req.authUser!.id }, { $push: { memberships: { eventId: event._id, role: "owner" } } });
  res.status(201).json(serializedEvent(await ensureEventSettings(event.toObject())));
}));

api.get("/events/:eventId", authenticate, requireEventRole(["owner", "collaborator"]), asyncRoute(async (req, res) => {
  const event = await Event.findById(routeParam(req, "eventId"))
    .select("+guestInviteTokenHash +chestAccessTokenHash")
    .lean();
  if (!event) throw new HttpError(404, "Evento no encontrado");
  res.json(serializedEvent(await ensureEventSettings(event)));
}));

api.patch("/events/:eventId", authenticate, requireEventRole(["owner"]), asyncRoute(async (req, res) => {
  const update = eventUpdateSchema.parse(req.body);
  const event = await Event.findById(routeParam(req, "eventId"));
  if (!event) throw new HttpError(404, "Evento no encontrado");
  const { settings: settingsUpdate, ...fields } = update;
  Object.assign(event, fields);
  const currentSettings = event.get("settings") as {
    timezone?: string;
    unlockAt?: Date;
    allowEarlyOpenForOwner?: boolean;
  } | undefined;
  const timezone = settingsUpdate?.timezone ?? currentSettings?.timezone ?? DEFAULT_EVENT_TIMEZONE;
  const unlockAt = settingsUpdate?.unlockAt
    ? new Date(settingsUpdate.unlockAt)
    : fields.date || settingsUpdate?.timezone || !currentSettings?.unlockAt
      ? getUnlockAt(event.date, timezone)
      : currentSettings.unlockAt;
  event.set("settings", {
    timezone,
    unlockAt,
    allowEarlyOpenForOwner: settingsUpdate?.allowEarlyOpenForOwner ??
      currentSettings?.allowEarlyOpenForOwner ?? false
  });
  await event.save();
  res.json(serializedEvent(await ensureEventSettings(event.toObject())));
}));

api.get("/events/:eventId/chest-status", authenticate, requireEventRole(["owner", "collaborator"]), asyncRoute(async (req, res) => {
  const event = await Event.findById(routeParam(req, "eventId"))
    .select("+guestInviteTokenHash +chestAccessTokenHash")
    .lean();
  if (!event) throw new HttpError(404, "Evento no encontrado");
  res.json(await chestStatus(await ensureEventSettings(event), req.eventRole!));
}));

api.get(
  "/events/by-slug/:slug/chest-status",
  authenticateIfProvided,
  requireChestAccess,
  asyncRoute(async (req, res) => {
    const slug = routeParam(req, "slug");
    const event = await Event.findOne({ slug })
      .select("+guestInviteTokenHash +chestAccessTokenHash")
      .lean();
    if (!event) throw new HttpError(404, "Evento no encontrado");
    res.json(await chestStatus(await ensureEventSettings(event), req.eventRole!));
  })
);

api.post("/events/:eventId/invitations", authenticate, requireEventRole(["owner", "collaborator"]), asyncRoute(async (req, res) => {
  const { guestName } = invitationSchema.parse(req.body);
  const rawToken = randomBytes(32).toString("base64url");
  const eventId = routeParam(req, "eventId");
  const guest = await Guest.create({ eventId, name: guestName });
  const invitation = await Invitation.create({
    eventId,
    guestName,
    guestId: guest._id,
    tokenHash: createHash("sha256").update(rawToken).digest("hex")
  });
  res.status(201).json({
    id: invitation.id,
    guestName,
    token: rawToken
  });
}));

api.get("/events/:eventId/invitations", authenticate, requireEventRole(["owner", "collaborator"]), asyncRoute(async (req, res) => {
  const invitations = await Invitation.find({ eventId: routeParam(req, "eventId"), revokedAt: null }).select("-tokenHash").sort({ createdAt: -1 }).lean();
  res.json(invitations);
}));

api.delete("/events/:eventId/invitations/:invitationId", authenticate, requireEventRole(["owner"]), asyncRoute(async (req, res) => {
  const result = await Invitation.updateOne(
    { _id: routeParam(req, "invitationId"), eventId: routeParam(req, "eventId"), revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
  if (!result.modifiedCount) throw new HttpError(404, "Invitación no encontrada");
  res.status(204).end();
}));

api.get("/events/:eventId/collaborators", authenticate, requireEventRole(["owner"]), asyncRoute(async (req, res) => {
  const eventId = routeParam(req, "eventId");
  const users = await User.find({ "memberships.eventId": eventId })
    .select("email memberships")
    .lean();
  res.json(users.flatMap(user =>
    user.memberships
      .filter((membership: { eventId: unknown }) => String(membership.eventId) === eventId)
      .map((membership: { role: string }) => ({ email: user.email, role: membership.role }))
  ));
}));

api.put("/events/:eventId/collaborators", authenticate, requireEventRole(["owner"]), asyncRoute(async (req, res) => {
  const { email: inputEmail } = collaboratorSchema.parse(req.body);
  const email = inputEmail.toLowerCase();
  const user = await User.findOne({ email });
  if (!user) throw new HttpError(404, "No existe una cuenta con ese correo");
  if (String(user._id) === req.authUser!.id) throw new HttpError(400, "El propietario ya tiene acceso al evento");
  const eventId = routeParam(req, "eventId");
  const membershipExists = user.memberships.some(
    (membership: { eventId: unknown }) => String(membership.eventId) === eventId
  );
  if (!membershipExists) {
    user.memberships.push({ eventId, role: "collaborator" });
    await user.save();
  }
  res.status(membershipExists ? 200 : 201).json({ email: user.email, role: "collaborator" });
}));

api.delete("/events/:eventId/collaborators", authenticate, requireEventRole(["owner"]), asyncRoute(async (req, res) => {
  const { email: inputEmail } = collaboratorSchema.parse(req.body);
  const email = inputEmail.toLowerCase();
  const user = await User.findOne({ email });
  if (!user) throw new HttpError(404, "Colaborador no encontrado");
  const result = await User.updateOne(
    { _id: user._id },
    { $pull: { memberships: { eventId: routeParam(req, "eventId"), role: "collaborator" } } }
  );
  if (!result.modifiedCount) throw new HttpError(404, "Colaborador no encontrado para este evento");
  res.status(204).end();
}));

api.get("/events/:eventId/guest-context", requireInvitation, asyncRoute(async (req, res) => {
  const event = await Event.findById(routeParam(req, "eventId")).select("title coupleNames date welcomeMessage").lean();
  if (!event) throw new HttpError(404, "Evento no encontrado");
  res.json({ event, guestName: req.invitation!.guestName });
}));

api.post("/events/:eventId/uploads/sign", guestWriteLimiter, requireInvitation, asyncRoute(async (req, res) => {
  if (!cloudinaryConfigured) throw new HttpError(503, "Las subidas multimedia aún no están configuradas");
  const { resourceType } = uploadSchema.parse(req.body);
  const assetCount = await MediaAsset.countDocuments({
    eventId: routeParam(req, "eventId"),
    guestId: req.invitation!.guestId,
    $or: [{ status: "ready" }, { expiresAt: { $gt: new Date() } }]
  });
  if (assetCount >= 5) throw new HttpError(400, "Solo se permiten 5 archivos por invitación");
  const assetId = randomBytes(18).toString("hex");
  const eventId = routeParam(req, "eventId");
  const publicId = `events/${eventId}/${assetId}`;
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { timestamp, public_id: publicId, type: "authenticated" };
  const signature = cloudinary.utils.api_sign_request(params, env.CLOUDINARY_API_SECRET!);
  await MediaAsset.create({
    eventId,
    guestId: req.invitation!.guestId,
    publicId,
    resourceType,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    status: "pending"
  });
  res.json({
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    signature,
    timestamp,
    publicId,
    type: params.type,
    resourceType
  });
}));

api.post("/events/:eventId/uploads/confirm", guestWriteLimiter, requireInvitation, asyncRoute(async (req, res) => {
  if (!cloudinaryConfigured) throw new HttpError(503, "Las subidas multimedia aún no están configuradas");
  const publicId = String(req.body.publicId ?? "");
  const asset = await MediaAsset.findOne({
    eventId: routeParam(req, "eventId"),
    guestId: req.invitation!.guestId,
    publicId,
    status: "pending",
    expiresAt: { $gt: new Date() }
  });
  if (!asset) throw new HttpError(404, "Subida no encontrada");
  const uploaded = await cloudinary.api.resource(publicId, {
    resource_type: asset.resourceType,
    type: "authenticated"
  });
  const limitBytes = asset.resourceType === "video" ? 100 * 1024 * 1024 : 15 * 1024 * 1024;
  const allowedFormats = asset.resourceType === "video"
    ? ["mp4", "webm", "mov"]
    : ["jpg", "jpeg", "png", "webp"];
  if (
    uploaded.bytes > limitBytes ||
    !allowedFormats.includes(String(uploaded.format).toLowerCase()) ||
    (asset.resourceType === "video" && uploaded.duration > 180)
  ) {
    await cloudinary.uploader.destroy(publicId, {
      resource_type: asset.resourceType,
      type: "authenticated"
    });
    await asset.deleteOne();
    throw new HttpError(400, "El archivo supera el límite permitido");
  }
  asset.format = uploaded.format;
  asset.bytes = uploaded.bytes;
  asset.duration = uploaded.duration;
  asset.status = "ready";
  asset.expiresAt = undefined;
  await asset.save();
  res.status(201).json({
    id: asset.id,
    url: cloudinary.utils.private_download_url(asset.publicId, asset.format!, {
      resource_type: asset.resourceType,
      type: "authenticated",
      expires_at: Math.floor(Date.now() / 1000) + 600
    }),
    resourceType: asset.resourceType
  });
}));

api.post("/events/:eventId/envelopes", guestWriteLimiter, requireInvitation, asyncRoute(async (req, res) => {
  const operationId = z.string().trim().regex(/^[\w-]{8,100}$/).parse(
    req.header("Idempotency-Key") ?? req.body.operationId
  );
  const eventId = routeParam(req, "eventId");
  const existing = await Envelope.findOne({ eventId, operationId });
  if (existing) {
    if (String(existing.guestId) !== req.invitation!.guestId) throw new HttpError(409, "La clave de operación ya está en uso");
    res.status(200).json(existing);
    return;
  }
  const submission = envelopeSubmissionSchema.parse({ ...req.body, operationId });
  const { message, design, assetIds } = submission;
  const assets = assetIds.length
    ? await MediaAsset.find({ _id: { $in: assetIds }, eventId, guestId: req.invitation!.guestId, status: "ready" })
    : [];
  if (assets.length !== assetIds.length) throw new HttpError(400, "Una o más fotografías o videos no son válidos");
  try {
    const envelope = await Envelope.create({
      eventId,
      guestId: req.invitation!.guestId,
      guestName: req.invitation!.guestName,
      operationId,
      message,
      design,
      assetIds: assets.map(asset => asset._id)
    });
    res.status(201).json(envelope);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      const duplicate = await Envelope.findOne({ eventId, operationId });
      if (duplicate && String(duplicate.guestId) === req.invitation!.guestId) {
        res.status(200).json(duplicate);
        return;
      }
      throw new HttpError(409, "La clave de operación ya está en uso");
    }
    throw error;
  }
}));

api.get(
  "/events/:eventId/envelopes",
  authenticateIfProvided,
  requireChestAccess,
  asyncRoute(async (req, res) => {
    const eventId = routeParam(req, "eventId");
    await assertChestUnlocked(req, eventId);
    const page = Math.max(1, Math.min(10000, Number.parseInt(String(req.query.page ?? "1"), 10) || 1));
    const limit = Math.max(1, Math.min(50, Number.parseInt(String(req.query.limit ?? "20"), 10) || 20));
    const [items, total] = await Promise.all([
      Envelope.find({ eventId }).select("_id guestName createdAt design").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Envelope.countDocuments({ eventId })
    ]);
    res.json({ items, page, limit, total });
  })
);

api.get(
  "/events/:eventId/envelopes/:envelopeId",
  authenticateIfProvided,
  requireChestAccess,
  asyncRoute(async (req, res) => {
    const eventId = routeParam(req, "eventId");
    await assertChestUnlocked(req, eventId);
    const envelope = await Envelope.findOne({ _id: routeParam(req, "envelopeId"), eventId }).lean();
    if (!envelope) throw new HttpError(404, "Sobre no encontrado");
    const assets = await MediaAsset.find({ _id: { $in: envelope.assetIds }, eventId }).select("publicId format resourceType").lean();
    res.json({
      ...envelope,
      assets: assets.map(asset => ({
        url: cloudinary.utils.private_download_url(asset.publicId, asset.format!, {
          resource_type: asset.resourceType,
          type: "authenticated",
          expires_at: Math.floor(Date.now() / 1000) + 600
        }),
        resourceType: asset.resourceType
      }))
    });
  })
);

api.get(
  "/events/:eventId/envelopes/:envelopeId/timelapse.mp4",
  authenticateIfProvided,
  requireChestAccess,
  asyncRoute(async (req, res) => {
    const eventId = routeParam(req, "eventId");
    await assertChestUnlocked(req, eventId);

    const envelope = await Envelope.findOne({
      _id: routeParam(req, "envelopeId"),
      eventId
    }).lean();
    if (!envelope) throw new HttpError(404, "Sobre no encontrado");

    const assets = await MediaAsset.find({
      _id: { $in: envelope.assetIds },
      eventId
    })
      .select("publicId format resourceType")
      .lean();

    const imageAssets = assets.filter(a => a.resourceType === "image");
    const videoAssets = assets.filter(a => a.resourceType === "video");
    const trimmedMessage = envelope.message?.trim() ?? "";

    if (!imageAssets.length && !videoAssets.length && !trimmedMessage) {
      throw new HttpError(400, "Este sobre no tiene contenido para generar el timelapse MP4");
    }

    const ffmpegBin = resolveFfmpegBinary();
    if (!ffmpegBin) {
      throw new HttpError(
        503,
        "El servicio de exportación de video (FFmpeg) no está disponible en el servidor"
      );
    }

    const workDir = await mkdtemp(path.join(tmpdir(), "cofre-timelapse-"));
    const outPath = path.join(workDir, "out.mp4");

    const runFfmpeg = (args: string[]) =>
      new Promise<void>((resolve, reject) => {
        const ff = spawn(ffmpegBin, args, { windowsHide: true });
        let stderr = "";

        ff.stderr.on("data", chunk => {
          stderr += chunk.toString();
        });

        ff.on("error", (err: NodeJS.ErrnoException) => {
          if (err.code === "ENOENT") {
            reject(
              new HttpError(
                503,
                "El servicio de exportación de video (FFmpeg) no está disponible en el servidor"
              )
            );
            return;
          }
          reject(err);
        });

        ff.on("close", code => {
          if (code === 0) {
            resolve();
            return;
          }
          reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(-400)}`));
        });
      });

    const downloadAsset = async (
      asset: (typeof assets)[number],
      index: number,
      downloadErrors: string[]
    ): Promise<string | null> => {
      const ext = (asset.format || (asset.resourceType === "video" ? "mp4" : "jpg")).toLowerCase();
      const expiresAt = Math.floor(Date.now() / 1000) + 600;

      const candidateUrls = [
        cloudinary.utils.private_download_url(asset.publicId, ext, {
          resource_type: asset.resourceType,
          type: "authenticated",
          expires_at: expiresAt
        }),
        cloudinary.utils.private_download_url(asset.publicId, ext, {
          resource_type: asset.resourceType,
          type: "authenticated",
          attachment: true,
          expires_at: expiresAt
        }),
        cloudinary.url(asset.publicId, {
          resource_type: asset.resourceType,
          type: "authenticated",
          sign_url: true,
          format: ext,
          secure: true
        })
      ].filter((url, i, arr): url is string => Boolean(url) && arr.indexOf(url) === i);

      for (const url of candidateUrls) {
        try {
          const resp = await fetch(url, { cache: "no-store" });
          if (!resp.ok) {
            const body = await resp.text().catch(() => "");
            downloadErrors.push(`#${index} (${asset.publicId}) -> ${resp.status} ${body.slice(0, 120)}`);
            continue;
          }

          const contentType = (resp.headers.get("content-type") ?? "").toLowerCase();
          const buf = Buffer.from(await resp.arrayBuffer());
          const expectedPrefix = asset.resourceType === "video" ? "video/" : "image/";
          if (buf.length === 0 || (contentType && !contentType.startsWith(expectedPrefix))) {
            downloadErrors.push(
              `#${index} (${asset.publicId}) -> content-type inesperado: ${contentType || "vacío"}`
            );
            continue;
          }

          const prefix = asset.resourceType === "video" ? "clip" : "frame";
          const filePath = path.join(workDir, `${prefix}-${String(index).padStart(3, "0")}.${ext}`);
          await writeFile(filePath, buf);
          return filePath;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          downloadErrors.push(`#${index} (${asset.publicId}) -> fetch error: ${msg}`);
        }
      }

      return null;
    };

    try {
      const downloadErrors: string[] = [];

      if (imageAssets.length > 0) {
        const imagePaths: string[] = [];
        for (let i = 0; i < imageAssets.length; i += 1) {
          const savedPath = await downloadAsset(imageAssets[i], i, downloadErrors);
          if (savedPath) {
            imagePaths.push(savedPath);
          } else {
            console.warn("[timelapse] No se pudo descargar imagen:", downloadErrors.at(-1));
          }
        }

        if (!imagePaths.length) {
          throw new HttpError(
            502,
            `No se pudieron descargar las imágenes del sobre (${downloadErrors[0] ?? "sin detalle"})`
          );
        }

        const listFile = path.join(workDir, "frames.txt");
        const listContent = imagePaths
          .map(p => `file '${p.replace(/'/g, "'\\''")}'\nduration 2.5`)
          .concat(`file '${imagePaths[imagePaths.length - 1].replace(/'/g, "'\\''")}'`)
          .join("\n");
        await writeFile(listFile, listContent, "utf8");

        await runFfmpeg([
          "-y",
          "-f", "concat",
          "-safe", "0",
          "-i", listFile,
          "-vf", "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black,format=yuv420p",
          "-c:v", "libx264",
          "-preset", "veryfast",
          "-crf", "23",
          "-movflags", "+faststart",
          outPath
        ]);
      } else if (videoAssets.length > 0) {
        const videoPath = await downloadAsset(videoAssets[0], 0, downloadErrors);
        if (!videoPath) {
          throw new HttpError(
            502,
            `No se pudo descargar el video del sobre (${downloadErrors[0] ?? "sin detalle"})`
          );
        }

        try {
          await runFfmpeg([
            "-y",
            "-i", videoPath,
            "-vf", "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black,format=yuv420p",
            "-c:v", "libx264",
            "-preset", "veryfast",
            "-crf", "23",
            "-c:a", "aac",
            "-movflags", "+faststart",
            outPath
          ]);
        } catch {
          await runFfmpeg([
            "-y",
            "-i", videoPath,
            "-vf", "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black,format=yuv420p",
            "-c:v", "libx264",
            "-preset", "veryfast",
            "-crf", "23",
            "-an",
            "-movflags", "+faststart",
            outPath
          ]);
        }
      } else {
        const msgFile = path.join(workDir, "message.txt");
        await writeFile(msgFile, trimmedMessage.slice(0, 600), "utf8");
        const escapedMsgFile = msgFile.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");

        try {
          await runFfmpeg([
            "-y",
            "-f", "lavfi",
            "-i", "color=c=#1c1714:s=1080x1920:d=6:r=30",
            "-vf", `drawtext=textfile='${escapedMsgFile}':fontcolor=white:fontsize=44:x=(w-text_w)/2:y=(h-text_h)/2:line_spacing=14,format=yuv420p`,
            "-c:v", "libx264",
            "-preset", "veryfast",
            "-crf", "23",
            "-movflags", "+faststart",
            outPath
          ]);
        } catch {
          await runFfmpeg([
            "-y",
            "-f", "lavfi",
            "-i", "color=c=#1c1714:s=1080x1920:d=6:r=30",
            "-vf", "format=yuv420p",
            "-c:v", "libx264",
            "-preset", "veryfast",
            "-crf", "23",
            "-movflags", "+faststart",
            outPath
          ]);
        }
      }

      const safeName = (envelope.guestName || "invitado")
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, "-") || "invitado";

      res.setHeader("Content-Type", "video/mp4");
      res.setHeader("Content-Disposition", `attachment; filename="timelapse-${safeName}.mp4"`);
      res.sendFile(outPath, err => {
        void rm(workDir, { recursive: true, force: true });
        if (err && !res.headersSent) {
          res.status(500).end();
        }
      });
    } catch (err) {
      await rm(workDir, { recursive: true, force: true });
      throw err;
    }
  })
);

api.patch("/events/:eventId/envelopes/:envelopeId/favorite", authenticate, requireEventRole(["owner", "collaborator"]), asyncRoute(async (req, res) => {
  const eventId = routeParam(req, "eventId");
  const envelope = await Envelope.findOne({ _id: routeParam(req, "envelopeId"), eventId }).select("_id");
  if (!envelope) throw new HttpError(404, "Sobre no encontrado");
  const favorite = await Favorite.findOne({ eventId, envelopeId: envelope._id, userId: req.authUser!.id });
  if (favorite) await favorite.deleteOne();
  else await Favorite.create({ eventId, envelopeId: envelope._id, userId: req.authUser!.id });
  res.json({ favorite: !favorite });
}));

api.get("/events/:eventId/favorites", authenticate, requireEventRole(["owner", "collaborator"]), asyncRoute(async (req, res) => {
  const favorites = await Favorite.find({ eventId: routeParam(req, "eventId"), userId: req.authUser!.id }).select("envelopeId").lean();
  res.json(favorites.map(item => String(item.envelopeId)));
}));

app.use("/api/v1", api);
app.use((_req, res) => res.status(404).json({ error: "Ruta no encontrada" }));
app.use(errorHandler);

export { app };
