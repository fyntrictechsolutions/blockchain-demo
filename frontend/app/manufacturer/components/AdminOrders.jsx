"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { deliverOrder, getOrders } from "../../../services/orderService";
import { DEMO_MODE } from "../../../services/dataMode";
import useDemoDataVersion from "../../../services/useDemoDataVersion";
import useAuth from "../../../services/useAuth";

const AdminOrdersContext = createContext(null);

function normalizeOrder(order) {
  const id = order.id ?? order._id ?? order.order_id;
  return {
    ...order,
    id: String(id ?? ""),
    orderId: order.order_id || order.orderCode || order.code || id || "—",
    buyer:
      order.buyer_company_name ||
      order.buyer_name ||
      order.buyer?.company ||
      order.buyer?.name ||
      order.buyer?.username ||
      "—",
    batch:
      order.batch_code ||
      order.batch?.batch_code ||
      order.batch?.batchCode ||
      order.items?.map((item) => item.batch_code).filter(Boolean).join(", ") ||
      order.batch ||
      "—",
    status: String(order.status || order.order_status || "unknown").toLowerCase(),
    canDeliver: order.can_deliver === true,
  };
}

function collectionItems(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data?.orders)) return data.orders;
  throw new Error("The orders API returned an unsupported response.");
}

function confirmedCustodyTransfer(result) {
  const txHash =
    result?.transaction_hash ||
    result?.tx_hash ||
    result?.custody_transfer?.transaction_hash;
  const status = String(
    result?.transaction_status ||
      result?.blockchain_status ||
      result?.custody_transfer?.status ||
      "",
  ).toLowerCase();

  return Boolean(
    txHash &&
      (result?.blockchain_confirmed === true ||
        ["confirmed", "finalized", "success", "successful"].includes(status)),
  );
}

export function AdminOrdersProvider({ children }) {
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState("");
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("info");
  const deliveryInProgress = useRef(new Set());
  const dataVersion = useDemoDataVersion();
  const { token, role, isAuthenticated, ready } = useAuth();
  const isManufacturer = ready && isAuthenticated && role === "manufacturer";

  useEffect(() => {
    let active = true;
    if (!ready || !isManufacturer) return undefined;

    Promise.resolve()
      .then(() => {
        if (active) setOrdersLoading(true);
        return getOrders(token);
      })
      .then((data) => {
        if (active) {
          setOrders(collectionItems(data).map(normalizeOrder));
          setLoadError("");
        }
      })
      .catch((error) => {
        if (active) setLoadError(error.message);
      })
      .finally(() => {
        if (active) setOrdersLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dataVersion, isManufacturer, ready, token]);

  const showMessage = (text, type = "info") => {
    setMessage(text);
    setMessageType(type);
  };
  const dismissMessage = () => showMessage("");

  const markDelivered = async (orderId) => {
    if (!isManufacturer) {
      showMessage("Manufacturer access is required for delivery actions.", "error");
      return;
    }
    const order = orders.find((item) => item.id === String(orderId));
    if (
      !order ||
      !order.canDeliver ||
      !["placed", "paid", "ready_for_delivery"].includes(order.status)
    ) {
      showMessage("This order is not eligible for delivery.", "error");
      return;
    }
    if (deliveryInProgress.current.size > 0) return;
    deliveryInProgress.current.add(String(orderId));

    try {
      setLoading(String(orderId));
      showMessage("");

      if (!token) throw new Error("Sign in before updating an order.");
      const result = await deliverOrder(orderId, token);
      if (DEMO_MODE) {
        if (result?.demoOnly !== true || result?.status !== "delivered_demo") {
          throw new Error("The demo delivery update was not saved.");
        }
        setOrders((previous) =>
          previous.map((item) =>
            item.id === String(orderId) ? normalizeOrder(result) : item,
          ),
        );
        showMessage(
          "Order marked delivered in demo mode. No blockchain custody transfer was submitted.",
          "warning",
        );
        return;
      }
      if (!confirmedCustodyTransfer(result)) {
        throw new Error(
          "The backend did not confirm a Sepolia custody transfer. Order status was not changed.",
        );
      }

      setOrders((previous) =>
        previous.map((order) =>
          order.id === String(orderId)
            ? {
                ...order,
                status: "delivered",
                transactionHash:
                  result.transaction_hash ||
                  result.tx_hash ||
                  result.custody_transfer?.transaction_hash,
              }
            : order,
        ),
      );

      try {
        const latestOrders = collectionItems(await getOrders(token)).map(
          normalizeOrder,
        );
        setOrders(latestOrders);
        showMessage("Custody transfer confirmed and order marked delivered.", "success");
      } catch (error) {
        showMessage(
          `Custody transfer confirmed, but the orders list could not be refreshed: ${error.message}`,
          "warning",
        );
      }
    } catch (error) {
      showMessage(error.message, "error");
    } finally {
      deliveryInProgress.current.delete(String(orderId));
      setLoading("");
    }
  };

  return (
    <AdminOrdersContext.Provider
      value={{
        orders,
        ordersLoading,
        loadError,
        loading,
        message,
        messageType,
        dismissMessage,
        markDelivered,
      }}
    >
      {children}
    </AdminOrdersContext.Provider>
  );
}

export function useAdminOrders() {
  const context = useContext(AdminOrdersContext);
  if (!context) {
    throw new Error("useAdminOrders must be used within AdminOrdersProvider");
  }
  return context;
}

export function AdminNotice({ message, type = "info" }) {
  if (!message) return null;

  const messageColor =
    type === "success"
      ? "bg-green-50 text-green-800"
      : type === "error"
        ? "bg-red-50 text-red-800"
        : type === "warning"
          ? "bg-amber-50 text-amber-800"
          : "bg-blue-50 text-blue-800";

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-lg p-4 text-sm ${messageColor}`}
    >
      {message}
    </div>
  );
}

export function AdminPageHeader({ title, description }) {
  return (
    <div className="mb-8">
      <p className="text-sm font-semibold text-blue-600">
        PROOFMESH MART / MANUFACTURER
      </p>
      <h1 className="mt-2 text-3xl font-bold text-gray-900">{title}</h1>
      <p className="mt-2 text-gray-500">{description}</p>
    </div>
  );
}

export function OrdersTable({
  orders,
  loading,
  ordersLoading,
  loadError,
  markDelivered,
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[650px] text-left text-sm">
        <thead className="bg-gray-50 text-gray-600">
          <tr>
            <th className="p-3">Order ID</th>
            <th className="p-3">Buyer</th>
            <th className="p-3">Batch Code</th>
            <th className="p-3">Status</th>
            <th className="p-3">Action</th>
          </tr>
        </thead>
        <tbody>
          {ordersLoading ? (
            <tr>
              <td colSpan="5" className="p-6 text-center text-gray-500">
                Loading orders...
              </td>
            </tr>
          ) : loadError ? (
            <tr>
              <td colSpan="5" className="p-6 text-center text-red-700">
                Unable to load orders: {loadError}
              </td>
            </tr>
          ) : !orders.length ? (
            <tr>
              <td colSpan="5" className="p-6 text-center text-gray-500">
                No orders are available.
              </td>
            </tr>
          ) : orders.map((order) => (
            <tr key={order.id} className="border-t">
              <td className="p-3 font-medium">{order.orderId}</td>
              <td className="p-3">{order.buyer}</td>
              <td className="p-3">{order.batch}</td>
              <td className="p-3">
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    ["delivered", "delivered_demo"].includes(order.status)
                      ? "bg-green-100 text-green-700"
                      : "bg-yellow-100 text-yellow-700"
                  }`}
                >
                  {order.status}
                </span>
              </td>
              <td className="p-3">
                {order.canDeliver &&
                ["placed", "paid", "ready_for_delivery"].includes(order.status) ? (
                  <button
                    type="button"
                    onClick={() => markDelivered(order.id)}
                    disabled={loading === String(order.id)}
                    className="rounded-lg bg-blue-600 px-3 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {loading === String(order.id)
                      ? "Updating..."
                      : "Mark Delivered"}
                  </button>
                ) : ["delivered", "delivered_demo"].includes(order.status) ? (
                  <span className="text-green-600">
                    {order.status === "delivered_demo"
                      ? "Delivered (demo)"
                      : "Delivered"}
                  </span>
                ) : (
                  <span className="text-gray-500">Not eligible</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
