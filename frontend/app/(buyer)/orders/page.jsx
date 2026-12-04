"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import StatusBadge from "../../../components/StatusBadge";
import RoleRouteGuard from "../../../components/RoleRouteGuard";
import { getAccessToken } from "../../../services/authService";
import { DEMO_MODE } from "../../../services/dataMode";
import {
  cancelOrder,
  getOrders,
  getPassport,
} from "../../../services/orderService";
import { getRegisteredBatches } from "../../../services/productService";
import useDemoDataVersion from "../../../services/useDemoDataVersion";

function collectionItems(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data?.orders)) return data.orders;
  throw new Error("The orders API returned an unsupported response.");
}

function orderItems(order) {
  if (Array.isArray(order.items)) return order.items;
  if (Array.isArray(order.order_items)) return order.order_items;
  return [];
}

function itemQuantity(item) {
  return Number(
    item.order_item_quantity ?? item.quantity ?? item.orderItemQuantity ?? 0,
  );
}

function orderDate(order) {
  return (
    order.order_created_at ||
    order.created_at ||
    order.createdAt ||
    order.order_date ||
    ""
  );
}

function batchCodeForItem(item, batchMap) {
  const directCode =
    item.batch_code ||
    item.batchCode ||
    item.batch?.batch_code ||
    item.batch?.batchCode;
  if (directCode) return String(directCode);
  const batchId =
    item.order_item_batch ??
    item.batch_id ??
    item.batch?.id ??
    item.batch;
  return batchMap.get(String(batchId))?.batchCode || "—";
}

function getBatchForItem(item, batchMap, batchIdMap) {
  const code = batchCodeForItem(item, batchMap);
  return (
    batchMap.get(code) ||
    batchIdMap.get(String(item.order_item_batch ?? item.batch_id ?? "")) ||
    null
  );
}

function passportDetails(response) {
  const outer = response?.batch || response || {};
  const batch = outer.batch || outer;
  return {
    batch,
    custody:
      outer.custody_timeline ||
      outer.custody_history ||
      outer.custody ||
      batch.custody_history ||
      [],
  };
}

function OrdersPageContent() {
  const [orders, setOrders] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [metadataError, setMetadataError] = useState("");
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [passportLoading, setPassportLoading] = useState(false);
  const [passportData, setPassportData] = useState({});
  const [cancellingOrderId, setCancellingOrderId] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const dataVersion = useDemoDataVersion();

  useEffect(() => {
    let active = true;
    const token = getAccessToken();

    Promise.allSettled([getOrders(token), getRegisteredBatches(token)])
      .then(([ordersResult, batchesResult]) => {
        if (!active) return;
        if (ordersResult.status === "fulfilled") {
          setOrders(collectionItems(ordersResult.value));
          setError("");
        } else {
          setOrders([]);
          setError(ordersResult.reason.message);
        }
        if (batchesResult.status === "fulfilled") {
          setBatches(batchesResult.value);
          setMetadataError("");
        } else {
          setBatches([]);
          setMetadataError(batchesResult.reason.message);
        }
      })
      .catch((loadError) => {
        if (active) {
          setOrders([]);
          setError(loadError.message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dataVersion]);

  const { batchMap, batchIdMap } = useMemo(() => {
    const byCode = new Map();
    const byId = new Map();
    for (const batch of batches) {
      const code = batch.batchCode || batch.batch_code;
      if (code) byCode.set(String(code), batch);
      if (batch.id !== undefined && batch.id !== null) {
        byId.set(String(batch.id), batch);
      }
    }
    return { batchMap: byCode, batchIdMap: byId };
  }, [batches]);

  const summary = useMemo(() => {
    const placed = orders.filter((order) =>
      ["placed", "pending", "paid", "ready_for_delivery"].includes(
        String(order.order_status || order.status || "").toLowerCase(),
      ),
    ).length;
    const delivered = orders.filter((order) =>
      ["delivered", "delivered_demo"].includes(
        String(order.order_status || order.status || "").toLowerCase(),
      ),
    ).length;
    const quantity = orders.reduce(
      (total, order) =>
        String(order.order_status || order.status || "").toLowerCase() ===
        "cancelled"
          ? total
          : total +
            orderItems(order).reduce((sum, item) => {
              const value = itemQuantity(item);
              return Number.isFinite(value) ? sum + value : sum;
            }, 0),
      0,
    );
    return { placed, delivered, quantity };
  }, [orders]);

  const openOrderDetails = async (order) => {
    setSelectedOrder(order);
    setPassportData({});
    const codes = Array.from(
      new Set(
        orderItems(order)
          .map((item) => batchCodeForItem(item, batchMap))
          .filter((code) => code && code !== "—"),
      ),
    );
    if (!codes.length) return;

    setPassportLoading(true);
    const results = await Promise.all(
      codes.map(async (code) => {
        try {
          return [code, { ...passportDetails(await getPassport(code)), error: "" }];
        } catch (requestError) {
          return [
            code,
            { batch: null, custody: [], error: requestError.message },
          ];
        }
      }),
    );
    const records = Object.fromEntries(results);
    setPassportData(records);
    setPassportLoading(false);
  };

  const closeDetails = () => setSelectedOrder(null);

  const handleCancelOrder = async (order) => {
    const orderId = order.order_id || order.orderId || order.id || order._id;
    setCancellingOrderId(String(orderId));
    setActionMessage("");
    try {
      const updatedOrder = await cancelOrder(orderId, getAccessToken());
      setOrders((current) =>
        current.map((item) =>
          String(item.order_id || item.orderId || item.id || item._id) ===
          String(orderId)
            ? updatedOrder
            : item,
        ),
      );
      if (
        selectedOrder &&
        String(
          selectedOrder.order_id ||
            selectedOrder.orderId ||
            selectedOrder.id ||
            selectedOrder._id,
        ) === String(orderId)
      ) {
        setSelectedOrder(updatedOrder);
      }
      setActionMessage("Order cancelled. Reserved batch stock has been restored.");
    } catch (requestError) {
      setActionMessage(requestError.message || "The order could not be cancelled.");
    } finally {
      setCancellingOrderId("");
    }
  };

  return (
    <section className="container-page py-10 sm:py-12">
      <div className="rounded-2xl bg-slate-950 px-6 py-8 text-white sm:px-8">
        <p className="font-bold uppercase tracking-widest text-blue-200">
          Buyer account
        </p>
        <h1 className="section-title mt-2 text-white">My orders</h1>
        <p className="mt-2 text-sm text-slate-300">
          Review your order history, batch passports, and available custody
          records.
        </p>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Total orders", orders.length, "bg-blue-50 text-blue-900"],
          ["Placed", summary.placed, "bg-amber-50 text-amber-900"],
          ["Delivered", summary.delivered, "bg-emerald-50 text-emerald-900"],
          [
            "Total quantity",
            `${summary.quantity.toLocaleString("en-IN")} tonnes`,
            "bg-slate-100 text-slate-900",
          ],
        ].map(([label, value, style]) => (
          <div key={label} className={`rounded-xl p-4 ${style}`}>
            <p className="text-sm font-semibold opacity-80">{label}</p>
            <p className="mt-2 text-2xl font-black">{value}</p>
          </div>
        ))}
      </div>

      {metadataError && (
        <p className="mt-5 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Order history is available, but batch metadata could not be loaded:
          {" "}{metadataError}
        </p>
      )}
      {actionMessage && (
        <p
          role="status"
          className="mt-4 rounded-lg bg-blue-50 p-3 text-sm font-semibold text-blue-900"
        >
          {actionMessage}
        </p>
      )}

      <div className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-bold text-slate-900">Order history</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
              <tr>
                <th className="p-3">Order ID</th>
                <th className="p-3">Date</th>
                <th className="p-3">Product</th>
                <th className="p-3">Batch</th>
                <th className="p-3">Quantity</th>
                <th className="p-3">Status</th>
                <th className="p-3">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="7" className="p-8 text-center text-slate-500">
                    Loading your orders...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan="7" className="p-8 text-center text-red-700">
                    Unable to load your orders: {error}
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan="7" className="p-8 text-center text-slate-500">
                    No orders yet. Your placed orders will appear here.
                  </td>
                </tr>
              ) : (
                orders.map((order, index) => {
                  const items = orderItems(order);
                  const productNames = Array.from(
                    new Set(
                      items
                        .map((item) => {
                          const batch = getBatchForItem(
                            item,
                            batchMap,
                            batchIdMap,
                          );
                          return (
                            item.product_name ||
                            item.product?.name ||
                            batch?.product_name ||
                            batch?.product?.name
                          );
                        })
                        .filter(Boolean),
                    ),
                  );
                  const codes = Array.from(
                    new Set(
                      items
                        .map((item) => batchCodeForItem(item, batchMap))
                        .filter((code) => code && code !== "—"),
                    ),
                  );
                  const quantity = items.reduce((sum, item) => {
                    const value = itemQuantity(item);
                    return Number.isFinite(value) ? sum + value : sum;
                  }, 0);
                  const orderId =
                    order.order_id ||
                    order.orderId ||
                    order.id ||
                    order._id ||
                    index + 1;
                  return (
                    <tr
                      key={String(orderId)}
                      className="border-t border-slate-100 align-top"
                    >
                      <td className="p-3 font-semibold text-slate-900">
                        #{orderId}
                      </td>
                      <td className="whitespace-nowrap p-3 text-slate-600">
                        {orderDate(order)
                          ? new Date(orderDate(order)).toLocaleDateString()
                          : "—"}
                      </td>
                      <td className="p-3">{productNames.join(", ") || "—"}</td>
                      <td className="p-3 font-mono text-xs">
                        {codes.join(", ") || "—"}
                      </td>
                      <td className="p-3">
                        {quantity
                          ? `${quantity.toLocaleString("en-IN")} tonnes${
                              String(
                                order.order_status || order.status || "",
                              ).toLowerCase() === "cancelled"
                                ? " (cancelled)"
                                : ""
                            }`
                          : "—"}
                      </td>
                      <td className="p-3">
                        <StatusBadge
                          status={String(
                            order.order_status || order.status || "placed",
                          ).toLowerCase()}
                        />
                      </td>
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={() => openOrderDetails(order)}
                          className="whitespace-nowrap rounded-lg border border-blue-900 px-3 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
                        >
                          View details
                        </button>
                        {!DEMO_MODE &&
                          String(
                            order.order_status || order.status || "",
                          ).toLowerCase() === "placed" && (
                            <button
                              type="button"
                              onClick={() => handleCancelOrder(order)}
                              disabled={cancellingOrderId === String(orderId)}
                              className="mt-2 block whitespace-nowrap rounded-lg border border-red-300 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
                            >
                              {cancellingOrderId === String(orderId)
                                ? "Cancelling..."
                                : "Cancel order"}
                            </button>
                          )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Link className="mt-6 inline-block font-bold text-blue-900" href="/shop">
        Continue shopping →
      </Link>

      {selectedOrder && (
        <div
          role="presentation"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDetails();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="buyer-order-detail-title"
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-blue-700">
                  Order details
                </p>
                <h2
                  id="buyer-order-detail-title"
                  className="mt-1 text-2xl font-black text-slate-900"
                >
                  #{selectedOrder.order_id ||
                    selectedOrder.orderId ||
                    selectedOrder.id ||
                    selectedOrder._id}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeDetails}
                aria-label="Close order details"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700"
              >
                Close
              </button>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <p className="rounded-lg bg-slate-50 p-3 text-sm">
                <span className="text-slate-500">Order date</span>
                <br />
                <strong>
                  {orderDate(selectedOrder)
                    ? new Date(orderDate(selectedOrder)).toLocaleString()
                    : "—"}
                </strong>
              </p>
              <p className="rounded-lg bg-slate-50 p-3 text-sm">
                <span className="text-slate-500">Status</span>
                <br />
                <StatusBadge
                  status={String(
                    selectedOrder.order_status ||
                      selectedOrder.status ||
                      "placed",
                  ).toLowerCase()}
                />
              </p>
            </div>
            <h3 className="mt-6 font-bold text-slate-900">Ordered batches</h3>
            <div className="mt-3 space-y-3">
              {orderItems(selectedOrder).map((item, index) => {
                const batch = getBatchForItem(item, batchMap, batchIdMap);
                const code = batchCodeForItem(item, batchMap);
                const passport = passportData[code];
                const details = passport?.batch || {};
                const custody = passport?.custody || [];
                const batchProduct =
                  item.product_name ||
                  item.product?.name ||
                  batch?.product_name ||
                  batch?.product?.name ||
                  "Steel product";
                return (
                  <article
                    key={`${code}-${index}`}
                    className="rounded-xl border border-slate-200 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-bold text-slate-900">{batchProduct}</p>
                        <p className="mt-1 font-mono text-sm text-slate-600">
                          Batch {code}
                        </p>
                        <p className="mt-1 text-sm text-slate-600">
                          Grade: {batch?.steel_grade || batch?.steelGrade || batch?.grade || "—"}
                          {" · "}
                          {String(
                            selectedOrder.order_status ||
                              selectedOrder.status ||
                              "",
                          ).toLowerCase() === "cancelled"
                            ? "Cancelled quantity"
                            : "Ordered quantity"}
                          : {itemQuantity(item) || "—"} tonnes
                        </p>
                      </div>
                      {code !== "—" && (
                        <Link
                          href={`/passport/${encodeURIComponent(code)}`}
                          className="text-sm font-semibold text-blue-800 underline"
                        >
                          View batch passport
                        </Link>
                      )}
                    </div>
                    {passportLoading ? (
                      <p className="mt-3 text-sm text-slate-500">
                        Loading passport and custody details...
                      </p>
                    ) : passport?.error ? (
                      <p className="mt-3 text-sm text-red-700">
                        Passport data unavailable: {passport.error}
                      </p>
                    ) : passport ? (
                      <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 text-sm">
                        <p>
                          Certificate hash:{" "}
                          <span className="break-all font-mono text-xs">
                            {details.certificate_hash ||
                              details.document_hash ||
                              details.certificateHash ||
                              batch?.certificate_hash ||
                              "Not supplied"}
                          </span>
                        </p>
                        {DEMO_MODE ? (
                          <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
                            Demo only — blockchain verification was not performed.
                          </p>
                        ) : (
                          <p className="text-xs text-slate-500">
                            Blockchain registration status is shown in the passport;
                            certificate verification requires a direct hash check.
                          </p>
                        )}
                        {custody.length > 0 ? (
                          <div>
                            <p className="font-semibold">Custody history</p>
                            <ul className="mt-2 space-y-2">
                              {custody.map((entry, custodyIndex) => {
                                const hash =
                                  entry.transaction_hash ||
                                  entry.tx_hash ||
                                  entry.transactionHash ||
                                  "";
                                return (
                                  <li
                                    key={`${hash || "custody"}-${custodyIndex}`}
                                    className="rounded-lg bg-slate-50 p-3"
                                  >
                                    <p>
                                      {entry.from_party ||
                                        entry.fromParty ||
                                        "Previous holder"}
                                      {" → "}
                                      {entry.to_party ||
                                        entry.toParty ||
                                        "New holder"}
                                    </p>
                                    {hash && (
                                      <a
                                        href={`https://sepolia.etherscan.io/tx/${hash}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="mt-1 block break-all font-mono text-xs text-blue-800 underline"
                                      >
                                        {hash}
                                      </a>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-500">
                            No custody history is available for this batch.
                          </p>
                        )}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      )}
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
