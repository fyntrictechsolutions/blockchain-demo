import { apiRequest } from "./api";

export function getChainTransactions(token) {
  return apiRequest("/api/chain/transactions/", { token });
}

export function getChainTransactionStatus(txHash, token) {
  return apiRequest(
    `/api/chain/transactions/${encodeURIComponent(txHash)}/`,
    { token },
  );
}
