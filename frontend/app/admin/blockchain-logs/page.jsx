"use client";

import { useEffect, useState } from "react";
import { AdminNotice, AdminPageHeader } from "../components/AdminOrders";
import { getAccessToken } from "../../../services/authService";
import { getChainTransactions } from "../../../services/chainTransactionService";

export default function ManufacturerBlockchainLogsPage() {
  const [transactions, setTransactions] = useState([]);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    getChainTransactions(getAccessToken())
      .then((entries) => {
        if (active) {
          if (!Array.isArray(entries)) {
            throw new Error("The blockchain history API returned an unsupported response.");
          }
          setTransactions(entries);
          setLoadError("");
        }
      })
      .catch((error) => {
        if (active) setLoadError(error.message);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      <AdminPageHeader
        title="Blockchain Logs"
        description="Review transaction records associated with your manufacturer company."
      />
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-bold text-gray-900">
          Transaction History
        </h2>
        <div className="mt-4">
          <AdminNotice
            message={loadError || "Only backend-recorded transactions are displayed."}
            type={loadError ? "error" : "info"}
          />
        </div>
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="p-3">Transaction Hash</th>
                <th className="p-3">Batch ID</th>
                <th className="p-3">Action</th>
                <th className="p-3">Block Number</th>
                <th className="p-3">Timestamp</th>
                <th className="p-3">Transaction Status</th>
              </tr>
            </thead>
            <tbody>
              {transactions.length ? (
                transactions.map((entry) => (
                  <tr key={entry.id} className="border-t">
                    <td className="p-3 font-mono text-xs">
                      {entry.transaction_hash || "—"}
                    </td>
                    <td className="p-3">{entry.batch_code || "—"}</td>
                    <td className="p-3">{entry.kind || "—"}</td>
                    <td className="p-3">{entry.block_number || "—"}</td>
                    <td className="p-3">
                      {entry.created_at
                        ? new Date(entry.created_at).toLocaleString()
                        : "—"}
                    </td>
                    <td className="p-3">{entry.status || "—"}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="6" className="p-6 text-center text-gray-500">
                    {loadError ? "No transaction records could be loaded." : "No transactions are available."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
