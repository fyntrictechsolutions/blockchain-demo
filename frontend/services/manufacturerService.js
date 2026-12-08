
import { apiRequest } from "./api";

export function getDashboard(token) {
  return apiRequest("/api/admin/dashboard/", { token });
}
