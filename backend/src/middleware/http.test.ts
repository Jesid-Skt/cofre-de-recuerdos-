import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";
import { createHash } from "node:crypto";

const mocks = vi.hoisted(() => ({
  findUserById: vi.fn(),
  eventExists: vi.fn(),
  findEventById: vi.fn()
}));

vi.mock("../modules/models.js", () => ({
  User: { findById: mocks.findUserById },
  Event: { exists: mocks.eventExists, findById: mocks.findEventById },
  Invitation: { findOne: vi.fn() }
}));

import { errorHandler, HttpError, requireChestAccess, requireEventRole } from "./http.js";

const eventId = "507f1f77bcf86cd799439011";

function runRoleCheck(role: string) {
  mocks.findUserById.mockReturnValue({
    select: () => ({
      lean: async () => ({ memberships: [{ eventId, role }] })
    })
  });
  mocks.eventExists.mockResolvedValue({ _id: eventId });

  const request = {
    authUser: { id: "user-id", email: "owner@example.test" },
    params: { eventId }
  } as Request;
  const next = vi.fn();
  requireEventRole(["owner"])(request, {} as Response, next as NextFunction);
  return { next, request };
}

describe("requireEventRole", () => {
  beforeEach(() => vi.clearAllMocks());

  it("continues to the protected route after confirming membership", async () => {
    const { next, request } = runRoleCheck("owner");

    await vi.waitFor(() => expect(next).toHaveBeenCalledOnce());
    expect(next).toHaveBeenCalledWith();
    expect(request.eventRole).toBe("owner");
  });

  it("passes an authorization error to Express for an insufficient role", async () => {
    const { next } = runRoleCheck("collaborator");

    await vi.waitFor(() => expect(next).toHaveBeenCalledOnce());
    expect(next.mock.calls[0][0]).toBeInstanceOf(HttpError);
    expect((next.mock.calls[0][0] as HttpError).status).toBe(403);
  });
});

describe("requireChestAccess", () => {
  beforeEach(() => vi.clearAllMocks());

  it("allows a valid chest bearer link without an admin session", async () => {
    const accessToken = "private-chest-link";
    mocks.findEventById.mockReturnValue({
      select: () => ({
        lean: async () => ({
          _id: eventId,
          chestAccessTokenHash: createHash("sha256").update(accessToken).digest("hex")
        })
      })
    });
    const request = {
      params: { eventId },
      header: () => accessToken
    } as unknown as Request;
    const next = vi.fn();

    requireChestAccess(request, {} as Response, next as NextFunction);

    await vi.waitFor(() => expect(next).toHaveBeenCalledOnce());
    expect(next).toHaveBeenCalledWith();
    expect(request.eventRole).toBe("owner");
    expect(mocks.findUserById).not.toHaveBeenCalled();
  });

  it("rejects a missing or invalid chest link when no admin is authenticated", async () => {
    mocks.findEventById.mockReturnValue({
      select: () => ({ lean: async () => ({ _id: eventId, chestAccessTokenHash: "another-hash" }) })
    });
    const request = {
      params: { eventId },
      header: () => "invalid-link"
    } as unknown as Request;
    const next = vi.fn();

    requireChestAccess(request, {} as Response, next as NextFunction);

    await vi.waitFor(() => expect(next).toHaveBeenCalledOnce());
    expect(next.mock.calls[0][0]).toBeInstanceOf(HttpError);
    expect((next.mock.calls[0][0] as HttpError).status).toBe(401);
  });
});

describe("errorHandler", () => {
  it("preserves unlockAt and serverTime details in a locked response", () => {
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));

    errorHandler(
      new HttpError(423, "El cofre todavía está bloqueado", {
        unlockAt: "2026-12-31T05:00:00.000Z",
        serverTime: "2026-12-30T12:00:00.000Z"
      }),
      {} as Request,
      { status } as unknown as Response,
      vi.fn()
    );

    expect(status).toHaveBeenCalledWith(423);
    expect(json).toHaveBeenCalledWith({
      error: "El cofre todavía está bloqueado",
      unlockAt: "2026-12-31T05:00:00.000Z",
      serverTime: "2026-12-30T12:00:00.000Z"
    });
  });
});
