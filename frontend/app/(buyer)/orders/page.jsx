"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import StatusBadge from "../../../components/StatusBadge";
import { getOrders } from "../../../services/orderService";
import { DEMO_MODE } from "../../../services/dataMode";
import useDemoDataVersion from "../../../services/useDemoDataVersion";
import RoleRouteGuard from "../../../components/RoleRouteGuard";
import { getAccessToken } from "../../../services/authService";

function OrdersPageContent() {
  const [orders, setOrders] = useState([]);
  const [message, setMessage] = useState("");
  const dataVersion = useDemoDataVersion();

  useEffect(() => {
    const token = getAccessToken();

    if (token || DEMO_MODE) {
      getOrders(token)
        .then((data) =>
          setOrders(Array.isArray(data) ? data : data.results || []),
        )
        .catch((error) => setMessage(error.message));
    }
  }, [dataVersion]);

  return (
    <section className="container-page py-12">
      <h1 className="section-title">My orders</h1>
      <p className="muted mt-2">View your placed orders and delivery status.</p>

      {message && (
        <p className="mt-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-900">
          {message}
        </p>
      )}

      <div className="mt-8 grid gap-3">
        {orders.map((order, index) => (
          <article
            className="card p-5"
            key={order.id || order._id || index}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-bold">
                Order #{order.orderId || order.id || order._id || index + 1}
              </h3>
              <StatusBadge status={(order.status || order.order_status || "placed").toLowerCase()} />
            </div>
            <p className="muted mt-2 text-sm">
              Order date:{" "}
              {order.created_at || order.createdAt
                ? new Date(order.created_at || order.createdAt).toLocaleDateString()
                : "—"}
              {order.demoOnly && " · demo data"}
            </p>
          </article>
        ))}
      </div>

      {!orders.length && (
        <p className="muted mt-6">
          Your previous orders will appear here after you log in.
        </p>
      )}

      <Link
        className="mt-6 inline-block font-bold text-blue-800"
        href="/shop"
      >
        Continue shopping →
      </Link>
    </section>
  );
}

export default function OrdersPage() {
  return (
    <RoleRouteGuard allowedRoles={["buyer"]}>
      <OrdersPageContent />
    </RoleRouteGuard>
  );
}
