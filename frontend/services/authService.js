
import { apiRequest } from "./api";
import { DEMO_MODE } from "./dataMode";
import {
  authenticateDemoUser,
  changeDemoPassword,
  registerDemoUser,
  requestDemoPasswordReset,
  resetDemoPassword,
} from "./demoDataService";

const USER_KEY = "proofmesh-user";
const ACCESS_KEY = "proofmesh-token";
const REFRESH_KEY = "proofmesh-refresh";

// Keep the frontend role names consistent:
// Backend ADMIN / MANUFACTURER → frontend manufacturer
// Backend BUYER → frontend buyer
export function normalizeRole(role) {
  const normalized = String(role || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

  if (
    ["admin", "administrator", "manufacturer"].includes(normalized)
  ) {
    return "manufacturer";
  }

  if (normalized === "buyer") {
    return "buyer";
  }

  return normalized;
}

// Get access token
export function getAccessToken() {
  if (typeof window === "undefined") return "";

  return (
    localStorage.getItem(ACCESS_KEY) ||
    localStorage.getItem("access") ||
    ""
  );
}

// Get refresh token
export function getRefreshToken() {
  if (typeof window === "undefined") return "";

  return (
    localStorage.getItem(REFRESH_KEY) ||
    localStorage.getItem("refresh") ||
    ""
  );
}

// Get current logged-in user
export function getCurrentUser() {
  if (typeof window === "undefined") return null;

  const rawUser =
    localStorage.getItem(USER_KEY) ||
    localStorage.getItem("user");

  if (!rawUser) return null;

  try {
    const user = JSON.parse(rawUser);

    const role = normalizeRole(
      user.role ||
        user.user_type ||
        user.account_type
    );

    return {
      ...user,
      role,
    };
  } catch {
    return null;
  }
}

// Get authentication snapshot
export function getAuthSnapshot() {
  if (typeof window === "undefined") return "";

  try {
    return JSON.stringify({
      token: getAccessToken(),
      user: getCurrentUser(),
    });
  } catch {
    return JSON.stringify({
      token: "",
      user: null,
    });
  }
}

// Convert snapshot into authentication state
export function getAuthStateFromSnapshot(snapshot) {
  const defaultState = {
    token: "",
    user: null,
    role: "",
    isAuthenticated: false,
  };

  if (!snapshot) return defaultState;

  try {
    const session = JSON.parse(snapshot);
    const user = session.user || null;
    const token = session.token || "";

    return {
      token,
      user,
      role: normalizeRole(user?.role),
      isAuthenticated: Boolean(token && user?.role),
    };
  } catch {
    return defaultState;
  }
}

// Subscribe to authentication changes
export function subscribeAuthChanges(callback) {
  if (typeof window === "undefined") {
    return () => {};
  }

  window.addEventListener("storage", callback);
  window.addEventListener("proofmesh-auth-change", callback);

  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("proofmesh-auth-change", callback);
  };
}

// Notify components when authentication changes
function notifyAuthChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new Event("proofmesh-auth-change")
    );
  }
}

// Save login session
export function saveAuthSession(data) {
  if (typeof window === "undefined") {
    throw new Error(
      "Sign-in sessions can only be saved in the browser."
    );
  }

  const access =
    data?.access ||
    data?.access_token ||
    data?.token;

  if (!access) {
    throw new Error(
      "The login response did not contain an access token."
    );
  }

  const rawUser =
    data?.user ||
    data?.profile ||
    {};

  const role = normalizeRole(
    rawUser.role ||
      rawUser.user_type ||
      rawUser.account_type ||
      data.role ||
      data.user_type
  );

  if (!["buyer", "manufacturer"].includes(role)) {
    throw new Error(
      "The login response must include an ADMIN or BUYER account role."
    );
  }

  const user = {
    ...rawUser,
    role,
  };

  localStorage.setItem(ACCESS_KEY, access);
  localStorage.setItem("access", access);

  const refresh =
    data?.refresh ||
    data?.refresh_token;

  if (refresh) {
    localStorage.setItem(REFRESH_KEY, refresh);
    localStorage.setItem("refresh", refresh);
  } else {
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem("refresh");
  }

  localStorage.setItem(
    USER_KEY,
    JSON.stringify(user)
  );

  localStorage.removeItem("user");

  notifyAuthChange();

  return user;
}

// Login
export function loginUser(credentials) {
  return DEMO_MODE
    ? authenticateDemoUser(credentials)
    : apiRequest("/api/auth/token/", {
        method: "POST",
        body: credentials,
      });
}

// Register
export function registerUser(details) {
  const frontendRole = normalizeRole(details.role);

  const backendRole = {
    buyer: "BUYER",
    manufacturer: "ADMIN",
  }[frontendRole];

  return DEMO_MODE
    ? registerDemoUser({
        ...details,
        role: frontendRole,
      })
    : apiRequest("/api/auth/register/", {
        method: "POST",
        body: {
          ...details,
          role: backendRole || details.role,
        },
      });
}

// Refresh access token
export async function refreshAccessToken(
  refresh = getRefreshToken()
) {
  if (!refresh) {
    throw new Error("A refresh token is required.");
  }

  const data = DEMO_MODE
    ? {
        access: `demo-access-${Date.now().toString(36)}`,
        refresh,
      }
    : await apiRequest(
        "/api/auth/token/refresh/",
        {
          method: "POST",
          body: { refresh },
        }
      );

  const access =
    data?.access ||
    data?.access_token;

  if (!access) {
    throw new Error(
      "The token refresh response did not contain an access token."
    );
  }

  if (typeof window !== "undefined") {
    localStorage.setItem(ACCESS_KEY, access);
    localStorage.setItem("access", access);

    const nextRefresh =
      data?.refresh ||
      data?.refresh_token;

    if (nextRefresh) {
      localStorage.setItem(REFRESH_KEY, nextRefresh);
      localStorage.setItem("refresh", nextRefresh);
    }

    notifyAuthChange();
  }

  return data;
}

// Validate optional backend endpoint
function configuredEndpoint(endpoint, actionName) {
  if (!endpoint) {
    throw new Error(
      `The backend ${actionName} endpoint has not been configured yet.`
    );
  }

  return endpoint.startsWith("/")
    ? endpoint
    : `/${endpoint}`;
}

// Request password reset
export function requestPasswordReset(email) {
  return DEMO_MODE
    ? requestDemoPasswordReset(email)
    : apiRequest(
        configuredEndpoint(
          process.env.NEXT_PUBLIC_AUTH_FORGOT_PASSWORD_PATH,
          "forgot-password"
        ),
        {
          method: "POST",
          body: { email },
        }
      );
}

// Reset password
export function resetPassword(details) {
  return DEMO_MODE
    ? resetDemoPassword(details)
    : apiRequest(
        configuredEndpoint(
          process.env.NEXT_PUBLIC_AUTH_RESET_PASSWORD_PATH,
          "reset-password"
        ),
        {
          method: "POST",
          body: details,
        }
      );
}

// Change password
export function changePassword(details) {
  return DEMO_MODE
    ? changeDemoPassword(details)
    : apiRequest(
        configuredEndpoint(
          process.env.NEXT_PUBLIC_AUTH_CHANGE_PASSWORD_PATH,
          "change-password"
        ),
        {
          method: "POST",
          body: details,
          token: getAccessToken(),
        }
      );
}

// Logout
export async function logoutUser() {
  const token = getAccessToken();
  const refresh = getRefreshToken();

  let warning = "";

  try {
    if (!DEMO_MODE && token) {
      const endpoint =
        process.env.NEXT_PUBLIC_AUTH_LOGOUT_PATH;

      if (endpoint) {
        await apiRequest(
          endpoint.startsWith("/")
            ? endpoint
            : `/${endpoint}`,
          {
            method: "POST",
            token,
            body: refresh
              ? { refresh }
              : undefined,
          }
        );
      } else {
        warning =
          "The backend logout endpoint is not configured; local sign-in was cleared.";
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
      ].forEach((key) => {
        localStorage.removeItem(key);
      });

      notifyAuthChange();
    }
  }

  return { warning };
}

// Google login
export function googleLogin(idToken) {
  if (DEMO_MODE) {
    throw new Error(
      "Google login requires backend mode."
    );
  }

  return apiRequest("/api/auth/google/", {
    method: "POST",
    body: {
      id_token: idToken,
    },
  });
}
