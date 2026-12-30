function normalizeApiBaseUrl(): string {
  const raw = import.meta.env.VITE_API_URL?.trim();
  const base = raw || "http://localhost:4000/api/v1";
  return base.replace(/\/+$/, "");
}

const API_URL = normalizeApiBaseUrl();

function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  if (API_URL.endsWith("/api/v1") && normalizedPath.startsWith("/api/v1/")) {
    return `${API_URL}${normalizedPath.slice("/api/v1".length)}`;
  }
  return `${API_URL}${normalizedPath}`;
}

export function getToken(): string | null {
  return sessionStorage.getItem("cofre-token");
}

export function setToken(token: string | null): void {
  if (token) sessionStorage.setItem("cofre-token", token);
  else sessionStorage.removeItem("cofre-token");
}

export async function api<T>(
  path: string,
  options: RequestInit & {
    invitationToken?: string;
    chestAccessToken?: string;
    idempotencyKey?: string;
  } = {}
): Promise<T> {
  const { invitationToken, chestAccessToken, idempotencyKey, headers: rawHeaders, body, ...rest } = options;
  const headers = new Headers(rawHeaders);

  if (body && !(body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const token = getToken();
  if (token && !headers.has("Authorization")) headers.set("Authorization", `Bearer ${token}`);
  if (invitationToken) headers.set("X-Invitation-Token", invitationToken);
  if (chestAccessToken) headers.set("X-Chest-Access-Token", chestAccessToken);
  if (idempotencyKey) headers.set("Idempotency-Key", idempotencyKey);

  const response = await fetch(buildApiUrl(path), {
    ...rest,
    body,
    headers,
  });

  if (!response.ok) {
    const result = await response
      .json()
      .catch(() => ({ error: "No se pudo completar la solicitud" })) as { error?: string };
    throw new Error(result.error ?? `Error ${response.status}`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
