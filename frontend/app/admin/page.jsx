"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AdminPageHeader,
  OrdersTable,
  useAdminOrders,
} from "./components/AdminOrders";
import AdminToast from "./components/AdminToast";
import { DEMO_MODE } from "../../services/dataMode";
import { getDemoDashboardStats } from "../../services/demoDataService";
import useDemoDataVersion from "../../services/useDemoDataVersion";

export default function AdminDashboardPage() {
  const {
    orders,
    ordersLoading,
    loadError,
    loading,
    message,
    messageType,
    dismissMessage,
    markDelivered,
  } = useAdminOrders();
  const [stats, setStats] = useState(null);
  const [statsError, setStatsError] = useState("");
  const dataVersion = useDemoDataVersion();
  useEffect(() => {
    if (!DEMO_MODE) return undefined;
    let active = true;
    Promise.resolve()
      .then(() => getDemoDashboardStats())
      .then((result) => {
        if (active) {
          setStats(result);
          setStatsError("");
        }
      })
      .catch((error) => {
        if (active) setStatsError(error.message);
      });
    return () => {
      active = false;
    };
  }, [dataVersion]);
  const unavailableStatsError = DEMO_MODE
    ? ""
    : "Dashboard statistics are not configured for the backend yet.";

  const summaryCards = [
    ["Total Products", stats?.totalProducts],
    ["Registered Batches", stats?.registeredBatches],
    ["Orders", ordersLoading ? null : orders.length],
    ["Blockchain Transactions", stats?.blockchainTransactions],
  ];
  const shortcuts = [
    ["Add Product", "/admin/products?action=create"],
    ["Products", "/admin/products"],
    ["Register Batch", "/admin/batches"],
    ["Registered Batches", "/admin/batches"],
    ["Orders", "/admin/orders"],
  ];

  return (
    <>
      <AdminPageHeader
        title="Dashboard"
        description="Manage your products, batches, and received orders."
      />
      {(statsError || unavailableStatsError) && (
        <p role="alert" className="mb-5 rounded-lg bg-red-50 p-3 text-sm text-red-800">
          Unable to load dashboard statistics: {statsError || unavailableStatsError}
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map(([title, value]) => (
          <div
            className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
            key={title}
          >
            <p className="text-sm text-gray-500">{title}</p>
            <h2 className="mt-2 text-3xl font-bold text-gray-900">
              {value ?? "—"}
            </h2>
            {title === "Blockchain Transactions" && DEMO_MODE && (
              <p className="mt-1 text-xs text-gray-500">
                No on-chain transactions are submitted in mock mode.
              </p>
            )}
          </div>
        ))}
      </div>
      <section className="mt-6 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-gray-900">Quick actions</h2>
        <div className="mt-4 flex flex-wrap gap-3">
          {shortcuts.map(([label, href]) => (
            <Link
              key={`${label}-${href}`}
              href={href}
              className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-50"
            >
              {label}
            </Link>
          ))}
        </div>
      </section>
      <section className="mt-8 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="mb-5 text-xl font-bold text-gray-900">Recent Orders</h2>
        <OrdersTable
          orders={orders}
          loading={loading}
          ordersLoading={ordersLoading}
          loadError={loadError}
          markDelivered={markDelivered}
        />
      </section>
      <AdminToast
        message={message}
        type={messageType}
        onDismiss={dismissMessage}
      />
    </>
  );
}
