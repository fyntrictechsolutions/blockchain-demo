
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getCartKey, useCart } from "../../../context/CartContext";
import RoleRouteGuard from "../../../components/RoleRouteGuard";
import { getAccessToken } from "../../../services/authService";
import { DEMO_MODE } from "../../../services/dataMode";
import { getRegisteredBatches } from "../../../services/productService";
import useDemoDataVersion from "../../../services/useDemoDataVersion";

function CartPageContent() {
  const {
    cartItems,
    cartLoaded,
    updateQuantity,
    removeFromCart,
    refreshCartAvailability,
    total,
  } = useCart();
  const [stockLoading, setStockLoading] = useState(!DEMO_MODE);
  const [stockError, setStockError] = useState(
    DEMO_MODE ? "Live inventory is unavailable in demo mode." : "",
  );
  const [quantityError, setQuantityError] = useState("");
  const dataVersion = useDemoDataVersion();

  useEffect(() => {
    if (!cartLoaded || DEMO_MODE) return undefined;
    let active = true;
    getRegisteredBatches(getAccessToken())
      .then((batches) => {
        if (!active) return;
        refreshCartAvailability(batches);
        setStockError("");
      })
      .catch((error) => {
        if (active) setStockError(error.message);
      })
      .finally(() => {
        if (active) setStockLoading(false);
      });

    return () => {
      active = false;
    };
  }, [cartLoaded, dataVersion, refreshCartAvailability]);

  const unavailableItems = cartItems.filter((item) => {
    const availableQuantity = Number(item.availableQuantity);
    return (
      !item.batchId ||
      item.stockAvailable === false ||
      !Number.isFinite(availableQuantity) ||
      Number(item.quantity) > availableQuantity
    );
  });
  const canCheckout =
    !DEMO_MODE &&
    cartLoaded &&
    !stockLoading &&
    !stockError &&
    unavailableItems.length === 0;

  return (
    <section className="container-page py-12">
      <h1 className="section-title">Your cart</h1>
      <p className="muted mt-2">Review your steel order before checkout.</p>

      {!cartItems.length ? (
        <div className="card mt-8 p-10 text-center">
          <p className="text-5xl">🛒</p>
          <h2 className="mt-4 text-xl font-bold">Your cart is empty</h2>
          <Link className="btn-primary mt-5" href="/shop">
            Browse products
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_320px]">
          {stockLoading && (
            <p className="lg:col-span-2 rounded-lg bg-blue-50 p-3 text-sm text-blue-900">
              Checking current batch availability...
            </p>
          )}
          {stockError && (
            <p role="alert" className="lg:col-span-2 rounded-lg bg-red-50 p-3 text-sm text-red-800">
              Current stock could not be verified. Refresh the page before
              checkout. {stockError}
            </p>
          )}
          {quantityError && (
            <p role="alert" className="lg:col-span-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              {quantityError}
            </p>
          )}
          {unavailableItems.length > 0 && !stockLoading && !stockError && (
            <p role="alert" className="lg:col-span-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              One or more selected batches no longer have enough stock. Adjust
              their quantities or remove them before checkout.
            </p>
          )}
          <div className="grid gap-3">
            {cartItems.map((item) => (
              <div
                className="card flex flex-wrap items-center justify-between gap-4 p-4"
                key={getCartKey(item)}
              >
                <div>
                  <h3 className="font-bold">{item.name}</h3>
                  <p className="muted text-sm">
                    {item.grade} · ₹
                    {Number(item.pricePerTonne).toLocaleString("en-IN")} / tonne
                  </p>
                  <p className="mt-1 font-mono text-xs text-slate-600">
                    Batch {item.batchCode || "unavailable"}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Available in batch: {DEMO_MODE
                      ? "unavailable"
                      : `${item.availableQuantity ?? "—"} tonnes`}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    aria-label="Quantity"
                    className="field w-20"
                    type="number"
                    min="0.01"
                    max={item.availableQuantity}
                    step="0.01"
                    value={item.quantity}
                    disabled={DEMO_MODE || item.stockAvailable === false}
                    onChange={(event) => {
                      const result = updateQuantity(
                        getCartKey(item),
                        event.target.value,
                      );
                      setQuantityError(result.ok ? "" : result.error);
                    }}
                  />
                  <button
                    className="text-sm font-bold text-red-600"
                    onClick={() => removeFromCart(getCartKey(item))}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>

          <aside className="card h-fit p-5">
            <h2 className="text-lg font-bold">Order summary</h2>
            <div className="mt-4 flex justify-between">
              <span className="muted">Subtotal</span>
              <b>₹{total.toLocaleString("en-IN")}</b>
            </div>
            <p className="muted mt-2 text-xs">
              Taxes and delivery charges, if applicable, will be confirmed by
              the backend.
            </p>
            {canCheckout ? (
              <Link className="btn-primary mt-6 w-full" href="/checkout">
                Continue to checkout
              </Link>
            ) : (
              <button
                type="button"
                disabled
                className="btn-primary mt-6 w-full cursor-not-allowed opacity-50"
              >
                {stockLoading ? "Checking stock..." : "Stock check required"}
              </button>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}

export default function CartPage() {
  return (
    <RoleRouteGuard allowedRoles={["buyer"]}>
      <CartPageContent />
    </RoleRouteGuard>
  );
}
