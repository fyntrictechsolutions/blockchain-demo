"use client";

import { useEffect, useState } from "react";
import { AdminNotice, AdminPageHeader } from "../components/AdminOrders";
import { DEMO_MODE } from "../../../services/dataMode";
import { getDemoActivity } from "../../../services/demoDataService";
import useDemoDataVersion from "../../../services/useDemoDataVersion";

export default function AdminBlockchainLogsPage() {
  const [activity, setActivity] = useState([]);
  const [loadError, setLoadError] = useState("");
  const dataVersion = useDemoDataVersion();

  useEffect(() => {
    if (!DEMO_MODE) return undefined;
    let active = true;
    Promise.resolve()
      .then(() => getDemoActivity())
      .then((entries) => {
        if (active) {
          setActivity(entries);
          setLoadError("");
        }
      })
      .catch((error) => {
        if (active) setLoadError(error.message);
      });
    return () => {
      active = false;
    };
  }, [dataVersion]);

  return (
    <>
      <AdminPageHeader
        title="Blockchain Logs"
        description="Review backend transactions when connected, or local demo activity while developing."
      />
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-bold text-gray-900">
          {DEMO_MODE ? "Demo Activity (not blockchain transactions)" : "Transaction History"}
        </h2>
        <div className="mt-4">
          <AdminNotice
            message={
              loadError ||
                (DEMO_MODE
                  ? "These local activity records are demo-only. No transaction hashes, blocks, or successful blockchain transactions are generated."
                  : "No blockchain transaction-history API is configured. No demo or fabricated transaction records are displayed.")
            }
            type="warning"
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
              {DEMO_MODE && activity.length ? (
                activity.map((entry) => (
                  <tr key={entry.id} className="border-t">
                    <td className="p-3 font-mono text-xs">
                      {entry.transactionHash || "— (not submitted)"}
                    </td>
                    <td className="p-3">{entry.batchId || "—"}</td>
                    <td className="p-3">{entry.action}</td>
                    <td className="p-3">{entry.blockNumber || "—"}</td>
                    <td className="p-3">
                      {entry.createdAt
                        ? new Date(entry.createdAt).toLocaleString()
                        : "—"}
                    </td>
                    <td className="p-3 text-amber-800">{entry.status}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="6" className="p-6 text-center text-gray-500">
                    {DEMO_MODE
                      ? "No local demo activity is available yet."
                      : "Transaction logs will appear when the backend history endpoint is available."}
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
