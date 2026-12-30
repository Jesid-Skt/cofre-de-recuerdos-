import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { Event, Invitation, User } from "../modules/models.js";
import { createHash } from "node:crypto";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
  }
}

export interface AuthUser {
  id: string;
  email: string;
}

export function routeParam(req: Request, name: string): string {
  const value = req.params[name];
  if (typeof value !== "string") throw new HttpError(400, `Parámetro inválido: ${name}`);
  return value;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
      eventRole?: "owner" | "collaborator";
      invitation?: { eventId: string; guestId: string; guestName: string };
    }
  }
}

export function asyncRoute(
  handler: (req: Request, res: Response) => Promise<unknown>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res).catch(next);
  };
}

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  try {
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
    if (!token) throw new HttpError(401, "Autenticación requerida");
    const payload = jwt.verify(token, env.JWT_SECRET);
    if (typeof payload === "string" || !payload.sub || !payload.email) {
      throw new HttpError(401, "Token inválido");
    }
    req.authUser = { id: payload.sub, email: String(payload.email) };
    next();
  } catch (error) {
    next(error instanceof HttpError ? error : new HttpError(401, "Token inválido o expirado"));
  }
}

export function authenticateIfProvided(req: Request, res: Response, next: NextFunction): void {
  if (!req.headers.authorization) {
    next();
    return;
  }
  authenticate(req, res, error => {
    if (error) req.authUser = undefined;
    next();
  });
}

export function requireChestAccess(req: Request, _res: Response, next: NextFunction): void {
  void (async () => {
    const eventId = req.params.eventId;
    const slug = req.params.slug;
    if (eventId && !mongoose.isValidObjectId(eventId)) {
      throw new HttpError(400, "Identificador de evento inválido");
    }
    if (!eventId && !slug) throw new HttpError(400, "Falta el identificador del evento");

    const event = eventId
      ? await Event.findById(eventId).select("+chestAccessTokenHash").lean()
      : await Event.findOne({ slug }).select("+chestAccessTokenHash").lean();
    if (!event) throw new HttpError(404, "Evento no encontrado");

    const accessToken = req.header("x-chest-access-token");
    if (accessToken && event.chestAccessTokenHash) {
      const accessTokenHash = createHash("sha256").update(accessToken).digest("hex");
      if (accessTokenHash === event.chestAccessTokenHash) {
        req.eventRole = "owner";
        return;
      }
    }

    if (!req.authUser) throw new HttpError(401, "Se requiere un enlace de cofre válido");
    const user = await User.findById(req.authUser.id).select("memberships").lean();
    const membership = user?.memberships.find(
      (item: { eventId: unknown; role: string }) =>
        String(item.eventId) === String(event._id) &&
        ["owner", "collaborator"].includes(item.role)
    );
    if (!membership) throw new HttpError(403, "No tienes acceso a este cofre");
    req.eventRole = membership.role as "owner" | "collaborator";
  })().then(() => next(), next);
}

export function requireEventRole(roles: Array<"owner" | "collaborator">) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    void (async () => {
      if (!req.authUser) throw new HttpError(401, "Autenticación requerida");
      const eventId = routeParam(req, "eventId");
      if (!mongoose.isValidObjectId(eventId)) throw new HttpError(400, "Identificador de evento inválido");
      const user = await User.findById(req.authUser.id).select("memberships").lean();
      const membership = user?.memberships.find(
        (item: { eventId: unknown; role: string }) =>
          String(item.eventId) === eventId && roles.includes(item.role as "owner" | "collaborator")
      );
      if (!membership || !(await Event.exists({ _id: eventId }))) {
        throw new HttpError(403, "No tienes acceso a este evento");
      }
      req.eventRole = membership.role as "owner" | "collaborator";
    })().then(() => next(), next);
  };
}

export function requireInvitation(req: Request, _res: Response, next: NextFunction): void {
  void (async () => {
    const eventId = routeParam(req, "eventId");
    if (!mongoose.isValidObjectId(eventId)) throw new HttpError(400, "Identificador de evento inválido");
    const token = req.header("x-invitation-token");
    if (!token) throw new HttpError(401, "Se requiere un enlace de invitación válido");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const invitation = await Invitation.findOne({
      tokenHash,
      revokedAt: null,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }]
    }).lean();
    if (invitation && String(invitation.eventId) === eventId) {
      req.invitation = {
        eventId: String(invitation.eventId),
        guestId: String(invitation.guestId),
        guestName: invitation.guestName
      };
      next();
      return;
    }

    const event = await Event.findOne({ _id: eventId, guestInviteTokenHash: tokenHash })
      .select("guestInviteGuestId")
      .lean();
    if (!event?.guestInviteGuestId) throw new HttpError(401, "La invitación no es válida o ha expirado");
    req.invitation = {
      eventId,
      guestId: String(event.guestInviteGuestId),
      guestName: "Invitado/a"
    };
    next();
  })().catch(next);
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message, ...error.details });
    return;
  }
  if (error && typeof error === "object" && "name" in error && error.name === "CastError") {
    res.status(400).json({ error: "Identificador inválido" });
    return;
  }
  if (error && typeof error === "object" && "name" in error && error.name === "ValidationError") {
    res.status(400).json({ error: "Datos de solicitud inválidos" });
    return;
  }
  if (error && typeof error === "object" && "name" in error && error.name === "ZodError") {
    res.status(400).json({ error: "Datos de solicitud inválidos", details: error });
    return;
  }
  if (error && typeof error === "object" && "code" in error && error.code === 11000) {
    res.status(409).json({ error: "Esta operación ya fue procesada" });
    return;
  }
  console.error(error);
  res.status(500).json({ error: "Error interno del servidor" });
}
