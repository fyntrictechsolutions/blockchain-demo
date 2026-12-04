"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import BatchCard from "../../../components/BatchCard";
import { useCart } from "../../../context/CartContext";
import { getProduct } from "../../../services/productService";
import useDemoDataVersion from "../../../services/useDemoDataVersion";
import useAuth from "../../../services/useAuth";
import { DEMO_MODE } from "../../../services/dataMode";

export default function ProductDetailsPage() {
  const { id } = useParams();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [qty, setQty] = useState("1");
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [error, setError] = useState("");
  const [cartMessage, setCartMessage] = useState("");
  const { addToCart } = useCart();
  const { role } = useAuth();
  const dataVersion = useDemoDataVersion();
  const batches = product?.batches || [];
  const availableBatches = DEMO_MODE ? [] : batches.filter((batch) => {
    const availableQuantity = Number(batch.availableQuantity);
    return (
      Boolean(batch.batchId || batch.id) &&
      Number.isFinite(availableQuantity) &&
      availableQuantity > 0
    );
  });
  const selectedBatch =
    availableBatches.find(
      (batch) => String(batch.batchId || batch.id) === selectedBatchId,
    ) || availableBatches[0];
  const availableQuantity = Number(selectedBatch?.availableQuantity);
  const orderQuantity = Number(qty);
  const quantityIsValid =
    Number.isFinite(orderQuantity) &&
    orderQuantity > 0 &&
    Number.isFinite(availableQuantity) &&
    orderQuantity <= availableQuantity;

  useEffect(() => {
    getProduct(id)
      .then((result) => {
        setProduct(result);
        const firstAvailable = (result.batches || []).find(
          (batch) =>
            Boolean(batch.batchId || batch.id) &&
            Number(batch.availableQuantity) > 0,
        );
        setSelectedBatchId(
          firstAvailable
            ? String(firstAvailable.batchId || firstAvailable.id)
            : "",
        );
        setQty("1");
        setError("");
      })
      .catch((requestError) => {
        setProduct(null);
        setError(requestError.message);
      })
      .finally(() => setLoading(false));
  }, [id, dataVersion]);

  if (loading) {
    return <div className="container-page py-16">Loading product...</div>;
  }

  if (!product) {
    return (
      <div className="container-page py-16 text-red-600">
        {error || "Product not found."}
      </div>
    );
  }

  return (
    <section className="container-page py-12">
      {/* Page navigation */}
      <Link className="text-sm font-bold text-blue-800" href="/shop">
        ← Back to shop
      </Link>

      <div className="mt-6 grid gap-8 md:grid-cols-2">
        <div className="flex min-h-72 items-center justify-center rounded-3xl bg-gradient-to-br from-slate-100 to-blue-50 text-8xl">
          🏗️
        </div>

        <div>
          <label className="block text-sm font-bold text-blue-800">
            Select an available batch<span className="required-indicator" aria-hidden="true">*</span>
            <select
              required
              className="field mt-2"
              value={selectedBatch ? String(selectedBatch.batchId || selectedBatch.id) : ""}
              onChange={(event) => {
                setSelectedBatchId(event.target.value);
                setQty("1");
                setCartMessage("");
              }}
            >
              <option value="">No available batches</option>
              {availableBatches.map((batch) => (
                  <option
                    key={batch.batchId || batch.id}
                    value={String(batch.batchId || batch.id)}
                  >
                    {batch.batchCode} · {batch.steelGrade || "Grade unavailable"} ·{" "}
                    {batch.availableQuantity} tonnes available
                  </option>
                ))}
            </select>
          </label>
          <h1 className="mt-4 text-3xl font-black">{product.name}</h1>
          <p className="muted mt-2">{product.steelBrand}</p>
          <p className="muted mt-3 leading-7">{product.description}</p>
          <p className="mt-4 text-sm font-semibold text-slate-700">
            Batch grade: {selectedBatch?.steelGrade || "—"}
          </p>
          <p className="text-sm text-slate-600">
            Available stock: {DEMO_MODE
              ? "Live inventory unavailable"
              : selectedBatch
                ? `${selectedBatch.availableQuantity} tonnes`
                : "Unavailable"}
          </p>
          <p className="mt-6 text-sm text-slate-500">Price per tonne</p>
          <p className="text-3xl font-black">
            ₹
            {Number(
              product.pricePerTonne || product.price_per_tonne || 0,
            ).toLocaleString("en-IN")}
          </p>

          <div className="mt-6 flex items-center gap-3">
            <label className="text-sm font-bold" htmlFor="qty">
              Quantity (tonnes)<span className="required-indicator" aria-hidden="true">*</span>
            </label>
            <input
              id="qty"
              className="field max-w-24"
              type="number"
              min="0.01"
              max={Number.isFinite(availableQuantity) ? availableQuantity : undefined}
              step="0.01"
              value={qty}
              onChange={(event) => setQty(event.target.value)}
            />
          </div>

          {role === "buyer" ? (
            <button
              className="btn-primary mt-5"
              disabled={!selectedBatch || !quantityIsValid}
              onClick={() => {
                const result = addToCart(
                  {
                    ...product,
                    id: product.id || product._id,
                    grade: selectedBatch?.steelGrade,
                    steelGrade: selectedBatch?.steelGrade,
                    batchId: String(selectedBatch?.batchId || selectedBatch?.id || ""),
                    batchCode: selectedBatch?.batchCode,
                    availableQuantity,
                    pricePerTonne:
                      product.pricePerTonne || product.price_per_tonne,
                  },
                  orderQuantity,
                );
                setCartMessage(
                  result.ok ? "Batch added to your cart." : result.error,
                );
              }}
            >
              Add selected batch to cart
            </button>
          ) : role === "manufacturer" ? (
            <Link href="/manufacturer/products" className="btn-primary mt-5 inline-flex">
              Manage products
            </Link>
          ) : (
            <Link href="/login" className="btn-primary mt-5 inline-flex">
              Login to purchase
            </Link>
          )}
          {role === "buyer" && cartMessage && (
            <p
              role="status"
              className="mt-3 text-sm font-semibold text-blue-900"
            >
              {cartMessage}
            </p>
          )}
          {role === "buyer" && selectedBatch && !quantityIsValid && (
            <p role="alert" className="mt-2 text-sm text-red-700">
              Enter a quantity up to {selectedBatch.availableQuantity} tonnes.
            </p>
          )}
        </div>
      </div>

      <div className="mt-12">
        <h2 className="section-title mb-5">Registered batches</h2>
        <div className="grid gap-3">
          {(product.batches || []).map((batch) => (
            <BatchCard
              key={batch.id || batch.batchCode}
              batch={batch}
              showInventory={!DEMO_MODE}
            />
          ))}
        </div>
        {!(product.batches || []).length && (
          <p className="muted">
            No batches have been registered for this product yet.
          </p>
        )}
      </div>
    </section>
  );
}
