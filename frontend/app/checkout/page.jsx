"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { getCartKey, useCart } from "../../context/CartContext";
import { createOrder } from "../../services/orderService";
import { DEMO_MODE } from "../../services/dataMode";
import RoleRouteGuard from "../../components/RoleRouteGuard";
import { getAccessToken } from "../../services/authService";
import { getRegisteredBatches } from "../../services/productService";

function CheckoutPageContent() {
  const { cartItems, cartLoaded, clearCart, refreshCartAvailability, total } = useCart();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");
  const [address, setAddress] = useState({
    fullName: "",
    phone: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    postalCode: "",
  });

  function updateAddress(field, value) {
    setAddress((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function submitOrder(event) {
    event.preventDefault();
    setSuccess("");
    setError("");

    const token = getAccessToken();
    if (!token) {
      setError("Please log in before placing an order.");
      return;
    }

    if (!cartItems.length) {
      setError("Your cart is empty.");
      return;
    }
    if (!cartLoaded) {
      setError("The cart is still loading. Please try again.");
      return;
    }
    if (DEMO_MODE) {
      setError("Order placement requires live batch inventory. Demo inventory cannot be used to place orders.");
      return;
    }
    if (cartItems.some((item) => !item.batchId)) {
      setError("Each cart item must have a selected batch. Remove it and add a specific batch from the shop.");
      return;
    }

    setBusy(true);

    try {
      const batches = await getRegisteredBatches(token);
      refreshCartAvailability(batches);
      const batchesById = new Map(
        batches.map((batch) => [String(batch.id), batch]),
      );
      const unavailable = cartItems.find((item) => {
        const batch = batchesById.get(String(item.batchId));
        const availableQuantity = Number(batch?.availableQuantity);
        return (
          !batch ||
          !Number.isFinite(availableQuantity) ||
          availableQuantity <= 0 ||
          Number(item.quantity) > availableQuantity
        );
      });
      if (unavailable) {
        throw new Error(
          `Batch ${unavailable.batchCode || unavailable.batchId} no longer has enough stock. Return to your cart and adjust the quantity.`,
        );
      }

      const items = cartItems.map((item) => ({
        batch: item.batchId,
        product: item.id,
        grade: item.grade || item.steelGrade || "",
        quantity: item.quantity,
      }));

      await createOrder(items, token, address);

      localStorage.setItem(
        "proofmesh-delivery-address",
        JSON.stringify(address),
      );
      clearCart();
      setSuccess("Your order has been placed successfully.");

      window.setTimeout(() => {
        router.push("/orders");
      }, 900);
    } catch (requestError) {
      setError(requestError.message || "Could not place the order.");
    } finally {
      setBusy(false);
    }
  }

  if (!cartItems.length && !success) {
    return (
      <section className="container-page py-12">
        <h1 className="section-title">Checkout</h1>
        <div className="card mt-8 p-10 text-center">
          <p className="text-5xl">🛒</p>
          <h2 className="mt-4 text-xl font-bold">Your cart is empty</h2>
          <Link className="btn-primary mt-5" href="/shop">
            Browse products
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="container-page py-12">
      <h1 className="section-title">Checkout</h1>
      <p className="muted mt-2">
        Review your order and enter the delivery address.
      </p>

      {DEMO_MODE && (
        <p role="alert" className="mt-5 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
          Live batch inventory is unavailable in demo mode. Configure the Django
          API to place an order.
        </p>
      )}

      {success && (
        <p className="mt-5 rounded-lg bg-emerald-50 p-4 text-sm font-bold text-emerald-800">
          {success}
        </p>
      )}

      {error && (
        <p className="mt-5 rounded-lg bg-red-50 p-4 text-sm font-bold text-red-700">
          {error}
        </p>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_360px]">
        <form
          id="checkout-form"
          onSubmit={submitOrder}
          className="card h-fit p-6"
        >
          <h2 className="text-xl font-bold">Delivery address</h2>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-bold">
              Full name<span className="required-indicator" aria-hidden="true">*</span>
              <input
                required
                className="field mt-2"
                value={address.fullName}
                onChange={(event) =>
                  updateAddress("fullName", event.target.value)
                }
                autoComplete="name"
              />
            </label>

            <label className="block text-sm font-bold">
              Phone number<span className="required-indicator" aria-hidden="true">*</span>
              <input
                required
                type="tel"
                className="field mt-2"
                value={address.phone}
                onChange={(event) =>
                  updateAddress("phone", event.target.value)
                }
                autoComplete="tel"
              />
            </label>

            <label className="block text-sm font-bold sm:col-span-2">
              Address line 1<span className="required-indicator" aria-hidden="true">*</span>
              <input
                required
                className="field mt-2"
                value={address.addressLine1}
                onChange={(event) =>
                  updateAddress("addressLine1", event.target.value)
                }
                autoComplete="address-line1"
              />
            </label>

            <label className="block text-sm font-bold sm:col-span-2">
              Address line 2
              <input
                className="field mt-2"
                value={address.addressLine2}
                onChange={(event) =>
                  updateAddress("addressLine2", event.target.value)
                }
                autoComplete="address-line2"
              />
            </label>

            <label className="block text-sm font-bold">
              City<span className="required-indicator" aria-hidden="true">*</span>
              <input
                required
                className="field mt-2"
                value={address.city}
                onChange={(event) =>
                  updateAddress("city", event.target.value)
                }
                autoComplete="address-level2"
              />
            </label>

            <label className="block text-sm font-bold">
              State<span className="required-indicator" aria-hidden="true">*</span>
              <input
                required
                className="field mt-2"
                value={address.state}
                onChange={(event) =>
                  updateAddress("state", event.target.value)
                }
                autoComplete="address-level1"
              />
            </label>

            <label className="block text-sm font-bold sm:col-span-2">
              Postal code<span className="required-indicator" aria-hidden="true">*</span>
              <input
                required
                className="field mt-2"
                value={address.postalCode}
                onChange={(event) =>
                  updateAddress("postalCode", event.target.value)
                }
                autoComplete="postal-code"
              />
            </label>
          </div>
        </form>

        <aside className="card h-fit p-5">
          <h2 className="text-lg font-bold">Order summary</h2>

          <div className="mt-4 grid gap-3">
            {cartItems.map((item) => {
              const price = Number(item.pricePerTonne || 0);
              const lineTotal = price * item.quantity;

              return (
                <div
                  key={getCartKey(item)}
                  className="border-b border-slate-100 pb-3"
                >
                  <div className="flex justify-between gap-4">
                    <div>
                      <p className="font-bold">{item.name}</p>
                      <p className="muted mt-1 text-xs">
                        Grade: {item.grade || item.steelGrade}
                      </p>
                      <p className="muted mt-1 text-xs">
                        Quantity: {item.quantity} tonne
                        {item.quantity === 1 ? "" : "s"}
                      </p>
                    </div>
                    <p className="font-bold">
                      ₹{lineTotal.toLocaleString("en-IN")}
                    </p>
                  </div>
                  <p className="muted mt-1 text-xs">
                    ₹{price.toLocaleString("en-IN")} per tonne
                  </p>
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex justify-between text-lg">
            <b>Subtotal</b>
            <b>₹{total.toLocaleString("en-IN")}</b>
          </div>

          <p className="muted mt-2 text-xs">
            Taxes and delivery charges, if applicable, are confirmed by the
            backend.
          </p>

          <button
            type="submit"
            form="checkout-form"
            disabled={busy || Boolean(success) || DEMO_MODE}
            className="btn-primary mt-6 w-full"
          >
            {busy ? "Placing order..." : "Place order"}
          </button>

          <Link
            className="mt-4 block text-center text-sm font-bold text-blue-800"
            href="/cart"
          >
            Back to cart
          </Link>
        </aside>
      </div>
    </section>
  );
}

export default function CheckoutPage() {
  return (
    <RoleRouteGuard allowedRoles={["buyer"]}>
      <CheckoutPageContent />
    </RoleRouteGuard>
  );
}
