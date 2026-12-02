
"use client";

import Link from "next/link";
import { getCartKey, useCart } from "../../../context/CartContext";
import RoleRouteGuard from "../../../components/RoleRouteGuard";

function CartPageContent() {
  const { cartItems, updateQuantity, removeFromCart, total } = useCart();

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
                </div>

                <div className="flex items-center gap-2">
                  <input
                    aria-label="Quantity"
                    className="field w-20"
                    type="number"
                    min="1"
                    value={item.quantity}
                    onChange={(event) =>
                      updateQuantity(getCartKey(item), event.target.value)
                    }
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
            <Link
              className="btn-primary mt-6 w-full"
              href="/checkout"
            >
              Continue to checkout
            </Link>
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
