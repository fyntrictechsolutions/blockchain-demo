import { apiRequest } from "./api";
import { DEMO_MODE } from "./dataMode";
import {
  authenticateDemoUser,
  changeDemoPassword,
  registerDemoAdmin as registerLocalDemoAdmin,
  registerDemoUser,
  requestDemoPasswordReset,
  resetDemoPassword,
} from "./demoDataService";

const USER_KEY = "proofmesh-user";
const ACCESS_KEY = "proofmesh-token";
const REFRESH_KEY = "proofmesh-refresh";

export function normalizeRole(role) {
  const normalized = String(role || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (normalized === "manufacturer" || normalized === "administrator") {
    return "admin";
  }
  return normalized;
}

export function getAccessToken() {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(ACCESS_KEY) || localStorage.getItem("access") || "";
}

export function getRefreshToken() {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(REFRESH_KEY) || localStorage.getItem("refresh") || "";
}

export function getCurrentUser() {
  if (typeof window === "undefined") return null;
  const rawUser = localStorage.getItem(USER_KEY) || localStorage.getItem("user");
  if (!rawUser) return null;

  try {
    const user = JSON.parse(rawUser);
    const role =
      user.is_superuser === true || user.is_staff === true
        ? "admin"
        : normalizeRole(user.role || user.user_type || user.account_type);
    return { ...user, role };
  } catch {
    return null;
  }
}

export function getAuthSnapshot() {
  if (typeof window === "undefined") return "";
  try {
    return JSON.stringify({
      token: getAccessToken(),
      user: getCurrentUser(),
    });
  } catch {
    return JSON.stringify({ token: "", user: null });
  }
}

export function getAuthStateFromSnapshot(snapshot) {
  if (!snapshot) return { token: "", user: null, role: "", isAuthenticated: false };
  try {
    const session = JSON.parse(snapshot);
    const user = session.user || null;
    return {
      token: session.token || "",
      user,
      role: user?.role || "",
      isAuthenticated: Boolean(session.token && user?.role),
    };
  } catch {
    return { token: "", user: null, role: "", isAuthenticated: false };
  }
}

export function subscribeAuthChanges(callback) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener("proofmesh-auth-change", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("proofmesh-auth-change", callback);
  };
}

function notifyAuthChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("proofmesh-auth-change"));
  }
}

export function saveAuthSession(data) {
  if (typeof window === "undefined") {
    throw new Error("Sign-in sessions can only be saved in the browser.");
  }

  const access = data?.access || data?.access_token || data?.token;
  if (!access) {
    throw new Error("The login response did not contain an access token.");
  }

  const rawUser = data.user || data.profile || {};
  const role =
    rawUser.is_superuser === true || rawUser.is_staff === true
      ? "admin"
      : normalizeRole(
          rawUser.role ||
            rawUser.user_type ||
            rawUser.account_type ||
            data.role ||
            data.user_type,
        );
  if (!["admin", "buyer"].includes(role)) {
    throw new Error(
      "The login response must include an ADMIN or BUYER account role.",
    );
  }

  const user = { ...rawUser, role };
  localStorage.setItem(ACCESS_KEY, access);
  localStorage.setItem("access", access);
  if (data.refresh || data.refresh_token) {
    const refresh = data.refresh || data.refresh_token;
    localStorage.setItem(REFRESH_KEY, refresh);
    localStorage.setItem("refresh", refresh);
  } else {
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem("refresh");
  }
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  localStorage.removeItem("user");
  notifyAuthChange();
  return user;
}

export function loginUser(credentials) {
  return DEMO_MODE
    ? authenticateDemoUser(credentials)
    : apiRequest("/api/auth/token/", {
        method: "POST",
        body: credentials,
      });
}

export function registerUser(details) {
  return DEMO_MODE
    ? registerDemoUser(details)
    : apiRequest("/api/auth/register/", {
        method: "POST",
        body: details,
      });
}

export function registerDemoAdmin(details) {
  if (!DEMO_MODE) {
    throw new Error("Demo Admin setup is only available in demo mode.");
  }
  return registerLocalDemoAdmin(details);
}

export async function refreshAccessToken(refresh = getRefreshToken()) {
  if (!refresh) throw new Error("A refresh token is required.");
  const data = DEMO_MODE
    ? {
        access: `demo-access-${Date.now().toString(36)}`,
        refresh,
      }
    : await apiRequest("/api/auth/token/refresh/", {
        method: "POST",
        body: { refresh },
      });
  const access = data?.access || data?.access_token;
  if (!access) {
    throw new Error("The token refresh response did not contain an access token.");
  }
  if (typeof window !== "undefined") {
    localStorage.setItem(ACCESS_KEY, access);
    localStorage.setItem("access", access);
    if (data.refresh || data.refresh_token) {
      const nextRefresh = data.refresh || data.refresh_token;
      localStorage.setItem(REFRESH_KEY, nextRefresh);
      localStorage.setItem("refresh", nextRefresh);
    }
    notifyAuthChange();
  }
  return data;
}

function configuredEndpoint(endpoint, actionName) {
  if (!endpoint) {
    throw new Error(
      `The backend ${actionName} endpoint has not been configured yet.`,
    );
  }
  return endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
}

export function requestPasswordReset(email) {
  return DEMO_MODE
    ? requestDemoPasswordReset(email)
    : apiRequest(
        configuredEndpoint(
          process.env.NEXT_PUBLIC_AUTH_FORGOT_PASSWORD_PATH,
          "forgot-password",
        ),
        { method: "POST", body: { email } },
      );
}

export function resetPassword(details) {
  return DEMO_MODE
    ? resetDemoPassword(details)
    : apiRequest(
        configuredEndpoint(
          process.env.NEXT_PUBLIC_AUTH_RESET_PASSWORD_PATH,
          "reset-password",
        ),
        { method: "POST", body: details },
      );
}

export function changePassword(details) {
  return DEMO_MODE
    ? changeDemoPassword(details)
    : apiRequest(
        configuredEndpoint(
          process.env.NEXT_PUBLIC_AUTH_CHANGE_PASSWORD_PATH,
          "change-password",
        ),
        {
          method: "POST",
          body: details,
          token: getAccessToken(),
        },
      );
}

export async function logoutUser() {
  const token = getAccessToken();
  let warning = "";
  try {
    if (!DEMO_MODE && token) {
      const endpoint = process.env.NEXT_PUBLIC_AUTH_LOGOUT_PATH;
      if (endpoint) {
        await apiRequest(endpoint.startsWith("/") ? endpoint : `/${endpoint}`, {
          method: "POST",
          token,
          body: getRefreshToken() ? { refresh: getRefreshToken() } : undefined,
        });
      } else {
        warning = "The backend logout endpoint is not configured; local sign-in was cleared.";
      }
    }
  } finally {
    if (typeof window !== "undefined") {
      [
        ACCESS_KEY,
        REFRESH_KEY,
        USER_KEY,
        "access",
        "refresh",
        "user",
      ].forEach((key) => localStorage.removeItem(key));
      notifyAuthChange();
    }
  }
  return { warning };
}
