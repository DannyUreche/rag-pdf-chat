// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
// Talking to the backend: the saved login token and a fetch wrapper that turns API errors into readable messages.

let token: string | null = null;
try { token = localStorage.getItem("token"); } catch { /* storage blocked: stay logged out */ }

let onUnauthorized: () => void = () => {};

export const getToken = (): string | null => token;

/** Saves the token after a login, or forgets it (null) on logout. */
export function setToken(t: string | null): void {
  token = t;
  try { if (t) localStorage.setItem("token", t); else localStorage.removeItem("token"); } catch { /* storage blocked */ }
}

/** What to do when the server says the session is no longer valid (the app logs out). */
export function setUnauthorizedHandler(fn: () => void): void { onUnauthorized = fn; }

type ErrorDetail = string | { msg?: string }[] | undefined;
const MESSAGES: Record<string, string> = {
  "Email already registered": "Există deja un cont cu acest email.",
  "Not authenticated": "Trebuie să fii autentificat.",
};

/** FastAPI sends either a string or a list of validation errors; this makes one Romanian sentence out of them. */
export function niceError(detail: ErrorDetail): string {
  if (Array.isArray(detail)) return detail.map((d) => d.msg || JSON.stringify(d)).join("; ");
  return (detail && MESSAGES[detail]) || detail || "";
}

/**
 * fetch with the login token attached. Throws an Error with a readable message when the request fails,
 * and returns null for 204 No Content.
 */
export async function api(path: string, opts: RequestInit = {}): Promise<Response | null> {
  const headers = new Headers(opts.headers);
  if (token) headers.set("Authorization", "Bearer " + token);
  const res = await fetch(path, { ...opts, headers });
  if (res.status === 401 && token) { onUnauthorized(); throw new Error("Sesiunea a expirat. Intră din nou în cont."); }
  if (!res.ok) {
    let detail = res.statusText;
    try { detail = niceError(((await res.json()) as { detail?: ErrorDetail }).detail) || detail; } catch { /* body is not JSON */ }
    throw new Error(detail || "Eroare " + res.status);
  }
  return res.status === 204 ? null : res;
}

/** Like api(), for requests that answer with JSON. */
export async function apiJson<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const res = await api(path, opts);
  return (res ? await res.json() : null) as T;
}

/** Request options for sending a JSON body. */
export const sendJson = (method: "POST" | "PATCH" | "PUT", body: unknown): RequestInit =>
  ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
