"use client";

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

  return (
    <>
      <AdminPageHeader
        title="Orders"
        description="Review order details and update fulfillment status."
      />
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
