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
    <>
      <AdminPageHeader
        title="Orders"
        description="Review orders associated with your products and available custody records."
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {[
          ["Total Orders", summary.total, "bg-blue-50 text-blue-900"],
          ["Placed Orders", summary.placed, "bg-orange-50 text-orange-900"],
          ["Delivered Orders", summary.delivered, "bg-green-50 text-green-900"],
        ].map(([label, value, style]) => (
          <div
            key={label}
            className={`rounded-xl border border-gray-200 p-5 shadow-sm ${style}`}
          >
            <p className="text-sm font-semibold opacity-80">{label}</p>
            <p className="mt-2 text-3xl font-black">
              {ordersLoading ? "—" : value}
            </p>
          </div>
        ))}
      </div>
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="mb-5 text-xl font-bold text-gray-900">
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
    </>
  );
}
