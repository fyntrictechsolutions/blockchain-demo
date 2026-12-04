import { apiRequest } from "./api";

export function getChainTransactions(token) {
  return apiRequest("/api/chain/transactions/", { token });
}
