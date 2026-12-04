import { apiRequest } from "./api";

export function getManufacturerDashboard(token) {
  return apiRequest("/api/manufacturer/dashboard/", { token });
}
