
"use client";

import { useMemo } from "react";
import {
  AdminPageHeader,
  OrdersTable,
  useAdminOrders,
} from "../components/AdminOrders";
import AdminToast from "../components/AdminToast";

export default function AdminOrdersPage() {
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

  const summary = useMemo(() => {
    const placed = orders.filter((order) =>
      ["placed", "paid", "ready_for_delivery"].includes(order.status),
    ).length;

    const delivered = orders.filter((order) =>
      ["delivered", "delivered_demo"].includes(order.status),
    ).length;

    return { total: orders.length, placed, delivered };
  }, [orders]);

  return (
    <div className="w-full min-w-0 overflow-hidden">
      <AdminPageHeader
        title="Orders"
        description="Review orders associated with your products and available custody records."
      />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          ["Total Orders", summary.total, "bg-blue-50 text-blue-900"],
          ["Placed Orders", summary.placed, "bg-orange-50 text-orange-900"],
          ["Delivered Orders", summary.delivered, "bg-green-50 text-green-900"],
        ].map(([label, value, style]) => (
          <div
            key={label}
            className={`min-w-0 rounded-xl border border-gray-200 p-4 shadow-sm sm:p-5 ${style}`}
          >
            <p className="text-sm font-semibold opacity-80">{label}</p>
            <p className="mt-2 text-2xl font-black sm:text-3xl">
              {ordersLoading ? "—" : value}
            </p>
          </div>
        ))}
      </div>

      <section className="w-full min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white p-3 shadow-sm sm:p-5">
        <h2 className="mb-5 text-lg font-bold text-gray-900 sm:text-xl">
          Order Management
        </h2>

        <OrdersTable
          orders={orders}
          loading={loading}
          ordersLoading={ordersLoading}
          loadError={loadError}
          markDelivered={markDelivered}
          showOrderDetails
        />
      </section>

      <AdminToast
        message={message}
        type={messageType}
        onDismiss={dismissMessage}
      />
    </div>
  );
}
