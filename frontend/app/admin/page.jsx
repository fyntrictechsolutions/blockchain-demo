
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import {
  AdminPageHeader,
  OrdersTable,
  useAdminOrders,
} from "./components/AdminOrders";

import AdminToast from "./components/AdminToast";

import { getAccessToken } from "../../services/authService";
import { getDashboard } from "../../services/manufacturerService";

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

  // Load dashboard statistics from backend
  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      try {
        const token = getAccessToken();

        if (!token) {
          throw new Error("Authentication token not found. Please log in again.");
        }

        const result = await getDashboard(token);

        if (active) {
          setStats(result);
          setStatsError("");
        }
      } catch (error) {
        if (active) {
          setStatsError(
            error?.message || "Unable to load dashboard statistics."
          );
        }
      }
    }

    loadDashboard();

    return () => {
      active = false;
    };
  }, []);

  // Dashboard summary cards
  const summaryCards = [
    ["Total Products", stats?.total_products],
    ["Registered Batches", stats?.registered_batches],
    [
      "Orders",
      stats?.orders ?? (ordersLoading ? null : orders.length),
    ],
    ["Blockchain Transactions", stats?.blockchain_transactions],
  ];

  // Dashboard shortcuts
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

      {/* Dashboard API error */}
      {statsError && (
        <p
          role="alert"
          className="mb-5 rounded-lg bg-red-50 p-3 text-sm text-red-800"
        >
          Unable to load dashboard statistics: {statsError}
        </p>
      )}

      {/* Summary cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map(([title, value]) => (
          <div
            key={title}
            className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
          >
            <p className="text-sm text-gray-500">{title}</p>

            <h2 className="mt-1 text-2xl font-bold text-gray-900">
              {value ?? "—"}
            </h2>
          </div>
        ))}
      </div>

      {/* Quick actions */}
      <section className="mt-5 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <h2 className="text-lg font-bold text-gray-900">
          Quick actions
        </h2>

        <div className="mt-3 flex flex-wrap gap-2">
          {shortcuts.map(([label, href]) => (
            <Link
              key={`${label}-${href}`}
              href={href}
              className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50"
            >
              {label}
            </Link>
          ))}
        </div>
      </section>

      {/* Recent orders */}
      <section className="mt-5 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-lg font-bold text-gray-900">
          Recent Orders
        </h2>

        <OrdersTable
          orders={orders}
          loading={loading}
          ordersLoading={ordersLoading}
          loadError={loadError}
          markDelivered={markDelivered}
        />
      </section>

      {/* Toast notification */}
      <AdminToast
        message={message}
        type={messageType}
        onDismiss={dismissMessage}
      />
    </>
  );
}
