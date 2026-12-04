import { apiRequest } from "./api";

export function getUserDirectory(token) {
  return apiRequest("/api/auth/users/", { token });
}

export function updateUserStatus(userId, isActive, token) {
  return apiRequest(`/api/auth/users/${encodeURIComponent(userId)}/status/`, {
    method: "PATCH",
    body: { is_active: isActive },
    token,
  });
}

export function getMyProfile(token) {
  return apiRequest("/api/auth/me/", { token });
}
