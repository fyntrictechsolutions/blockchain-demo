const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
).replace(/\/+$/, "");

function formatApiError(value) {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(formatApiError).join(" ");
  if (value && typeof value === "object") {
    return Object.entries(value)
      .map(([field, message]) => `${field}: ${formatApiError(message)}`)
      .join("; ");
  }
  return "";
}

export async function apiRequest(
  path,
  { method = "GET", body, token, headers = {}, ...options } = {},
) {
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      ...(isForm ? {} : body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body ? { body: isForm ? body : JSON.stringify(body) } : {}),
    ...options,
  });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      formatApiError(data?.detail ?? data?.message ?? data?.error ?? data) ||
      `Request failed (${response.status})`;
    throw new Error(message);
  }

  return data;
}

export { API_BASE };
