// The one place that talks to the API: base URL, token, language, errors and downloads.
import { lang, t } from "./i18n";

const BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";
const TOKEN_KEY = "lucrio.token";

export const token = {
  get: () => sessionStorage.getItem(TOKEN_KEY),
  set: (value) => sessionStorage.setItem(TOKEN_KEY, value),
  clear: () => sessionStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

// JSON in, JSON out. A non-JSON answer (a file) comes back as the raw Response.
export async function api(path, { body, method = body ? "POST" : "GET" } = {}) {
  // the API writes its messages and spreadsheets in the language on screen
  const headers = { "Accept-Language": lang };
  if (token.get()) headers.Authorization = `Bearer ${token.get()}`;
  if (body) headers["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetch(BASE_URL + path, { method, headers, body: body && JSON.stringify(body) });
  } catch {
    throw new ApiError(t("Could not reach the server. Is the API running?"), 0, null);
  }

  if (response.status === 401 && path !== "/auth/login") {
    token.clear();
    window.location.assign("/login");
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new ApiError(data.error || t("Request failed ({status})", { status: response.status }), response.status, data);
  }
  return (response.headers.get("Content-Type") || "").includes("json") ? response.json() : response;
}

// Downloads go through fetch, so the token stays in the header instead of the URL.
export async function download(path, body) {
  const response = await api(path, { body });
  const name = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") || "")?.[1] || "download.xlsx";
  const url = URL.createObjectURL(await response.blob());
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  URL.revokeObjectURL(url);
}
