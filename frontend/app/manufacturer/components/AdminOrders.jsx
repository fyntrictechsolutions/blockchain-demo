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
  const items = Array.isArray(order.items)
    ? order.items
    : Array.isArray(order.order_items)
      ? order.order_items
      : [];
  const quantity = items.reduce((total, item) => {
    const itemQuantity = Number(
      item.order_item_quantity ?? item.quantity ?? item.orderItemQuantity ?? 0,
    );
    return Number.isFinite(itemQuantity) ? total + itemQuantity : total;
  }, 0);
  const custodyTransfer =
    order.custodyTransfer || order.custody_transfer || null;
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
      items.map((item) => item.batch_code).filter(Boolean).join(", ") ||
      order.batch ||
      "—",
    orderDate:
      order.order_created_at ||
      order.created_at ||
      order.createdAt ||
      order.order_date ||
      "",
    quantity,
    items,
    custodyTransfer,
    transactionHash:
      order.transaction_hash ||
      order.tx_hash ||
      custodyTransfer?.transaction_hash ||
      custodyTransfer?.tx_hash ||
      "",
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
    result?.custody_transfer?.transaction_hash ||
    result?.custodyTransfer?.transaction_hash;
  const status = String(
    result?.transaction_status ||
      result?.blockchain_status ||
      result?.custody_transfer?.status ||
      result?.custodyTransfer?.status ||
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

      const custodyTransfer =
        result.custody_transfer || result.custodyTransfer || null;
      const transactionHash =
        result.transaction_hash ||
        result.tx_hash ||
        custodyTransfer?.transaction_hash ||
        custodyTransfer?.tx_hash ||
        "";

      setOrders((previous) =>
        previous.map((order) =>
          order.id === String(orderId)
            ? {
                ...order,
                status: "delivered",
                custodyTransfer: custodyTransfer || order.custodyTransfer,
                transactionHash: transactionHash || order.transactionHash,
              }
            : order,
        ),
      );

      try {
        const latestOrders = collectionItems(await getOrders(token)).map(
          normalizeOrder,
        );
        setOrders(
          latestOrders.map((latestOrder) => {
            const previousOrder = orders.find(
              (item) => item.id === latestOrder.id,
            );
            return {
              ...latestOrder,
              custodyTransfer:
                latestOrder.custodyTransfer ||
                (latestOrder.id === String(orderId) ? custodyTransfer : null) ||
                previousOrder?.custodyTransfer ||
                null,
              transactionHash:
                latestOrder.transactionHash ||
                (latestOrder.id === String(orderId) ? transactionHash : "") ||
                previousOrder?.transactionHash ||
                "",
            };
          }),
        );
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
  showOrderDetails = false,
}) {
  const [selectedOrder, setSelectedOrder] = useState(null);
  const columns = showOrderDetails ? 8 : 5;
  const selectedCustody = selectedOrder?.custodyTransfer;
  const selectedTransactionHash =
    selectedOrder?.transactionHash ||
    selectedCustody?.transaction_hash ||
    selectedCustody?.tx_hash ||
    "";

  return (
    <>
      <div className="overflow-x-auto">
        <table className={`w-full ${showOrderDetails ? "min-w-[1100px]" : "min-w-[650px]"} text-left text-sm`}>
          <thead className="bg-gray-50 text-gray-600">
            <tr>
              <th className="p-3">Order ID</th>
              <th className="p-3">Buyer</th>
              <th className="p-3">Batch Code</th>
              {showOrderDetails && (
                <>
                  <th className="p-3">Quantity</th>
                  <th className="p-3">Date</th>
                  <th className="p-3">Custody Transaction</th>
                </>
              )}
              <th className="p-3">Status</th>
              <th className="p-3">Action</th>
            </tr>
          </thead>
          <tbody>
            {ordersLoading ? (
              <tr>
                <td colSpan={columns} className="p-6 text-center text-gray-500">
                  Loading orders...
                </td>
              </tr>
            ) : loadError ? (
              <tr>
                <td colSpan={columns} className="p-6 text-center text-red-700">
                  Unable to load orders: {loadError}
                </td>
              </tr>
            ) : !orders.length ? (
              <tr>
                <td colSpan={columns} className="p-6 text-center text-gray-500">
                  No orders are available.
                </td>
              </tr>
            ) : orders.map((order) => {
              const statusColor =
                ["delivered", "delivered_demo"].includes(order.status)
                  ? "bg-green-100 text-green-700"
                  : ["failed", "cancelled", "canceled"].includes(order.status)
                    ? "bg-red-100 text-red-700"
                    : "bg-orange-100 text-orange-800";
              const custody = order.custodyTransfer;
              const transactionHash =
                order.transactionHash ||
                custody?.transaction_hash ||
                custody?.tx_hash ||
                "";

              return (
                <tr key={order.id} className="border-t align-top">
                  <td className="p-3 font-medium">{order.orderId}</td>
                  <td className="p-3">{order.buyer}</td>
                  <td className="p-3">{order.batch}</td>
                  {showOrderDetails && (
                    <>
                      <td className="p-3">
                        {order.quantity
                          ? `${order.quantity.toLocaleString("en-IN")} tonnes`
                          : "—"}
                      </td>
                      <td className="whitespace-nowrap p-3">
                        {order.orderDate
                          ? new Date(order.orderDate).toLocaleDateString()
                          : "—"}
                      </td>
                      <td className="max-w-[220px] p-3">
                        {transactionHash ? (
                          <a
                            href={`https://sepolia.etherscan.io/tx/${transactionHash}`}
                            target="_blank"
                            rel="noreferrer"
                            className="break-all font-mono text-xs text-blue-800 underline"
                          >
                            {transactionHash}
                          </a>
                        ) : (
                          <span className="text-xs text-gray-500">
                            Not available
                          </span>
                        )}
                      </td>
                    </>
                  )}
                  <td className="p-3">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${statusColor}`}
                    >
                      {order.status}
                    </span>
                  </td>
                  <td className="p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {showOrderDetails && (
                        <button
                          type="button"
                          onClick={() => setSelectedOrder(order)}
                          className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                        >
                          View Details
                        </button>
                      )}
                      {order.canDeliver &&
                      ["placed", "paid", "ready_for_delivery"].includes(order.status) ? (
                        <button
                          type="button"
                          onClick={() => markDelivered(order.id)}
                          disabled={loading === String(order.id)}
                          className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                        >
                          {loading === String(order.id)
                            ? "Updating..."
                            : "Mark Delivered"}
                        </button>
                      ) : ["delivered", "delivered_demo"].includes(order.status) ? (
                        <span className="text-xs text-green-700">
                          {order.status === "delivered_demo"
                            ? "Delivered (demo)"
                            : "Delivered"}
                        </span>
                      ) : !showOrderDetails ? (
                        <span className="text-gray-500">Not eligible</span>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {selectedOrder && (
        <div
          role="presentation"
          className="fixed inset-0 z-50 flex items-center justify-center bg-gray-950/60 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedOrder(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="manufacturer-order-detail-title"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-blue-700">
                  Manufacturer order
                </p>
                <h2
                  id="manufacturer-order-detail-title"
                  className="mt-1 text-2xl font-bold text-gray-900"
                >
                  {selectedOrder.orderId}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700"
              >
                Close
              </button>
            </div>
            <dl className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-gray-50 p-3">
                <dt className="text-xs text-gray-500">Buyer</dt>
                <dd className="mt-1 font-semibold">{selectedOrder.buyer}</dd>
              </div>
              <div className="rounded-lg bg-gray-50 p-3">
                <dt className="text-xs text-gray-500">Status</dt>
                <dd className="mt-1 font-semibold capitalize">{selectedOrder.status}</dd>
              </div>
              <div className="rounded-lg bg-gray-50 p-3">
                <dt className="text-xs text-gray-500">Order date</dt>
                <dd className="mt-1 font-semibold">
                  {selectedOrder.orderDate
                    ? new Date(selectedOrder.orderDate).toLocaleString()
                    : "—"}
                </dd>
              </div>
              <div className="rounded-lg bg-gray-50 p-3">
                <dt className="text-xs text-gray-500">Quantity</dt>
                <dd className="mt-1 font-semibold">
                  {selectedOrder.quantity
                    ? `${selectedOrder.quantity.toLocaleString("en-IN")} tonnes`
                    : "—"}
                </dd>
              </div>
            </dl>
            <div className="mt-5 rounded-lg border border-gray-200 p-4">
              <h3 className="font-bold text-gray-900">Blockchain custody</h3>
              {selectedCustody || selectedTransactionHash ? (
                <>
                  <p className="mt-2 text-sm text-gray-600">
                    Status:{" "}
                    {selectedCustody?.status || "Submitted"}
                    {selectedCustody?.block_number
                      ? ` · Block ${selectedCustody.block_number}`
                      : ""}
                  </p>
                  {selectedTransactionHash && (
                    <a
                      href={`https://sepolia.etherscan.io/tx/${selectedTransactionHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 block break-all font-mono text-xs text-blue-800 underline"
                    >
                      {selectedTransactionHash}
                    </a>
                  )}
                </>
              ) : (
                <p className="mt-2 text-sm text-gray-500">
                  No custody transaction details were returned for this order.
                </p>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
