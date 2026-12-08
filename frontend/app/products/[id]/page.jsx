
"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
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

  const availableBatches = useMemo(() => {
    if (DEMO_MODE) return [];

    return batches.filter((batch) => {
      const availableQuantity = Number(batch.availableQuantity);

      return (
        Boolean(batch.batchId || batch.id) &&
        Number.isFinite(availableQuantity) &&
        availableQuantity > 0
      );
    });
  }, [batches]);

  const selectedBatch = availableBatches.find(
    (batch) =>
      String(batch.batchId || batch.id) === selectedBatchId,
  );

  const availableQuantity = Number(
    selectedBatch?.availableQuantity,
  );

  const orderQuantity = Number(qty);

  const quantityIsValid =
    qty.trim() !== "" &&
    Number.isFinite(orderQuantity) &&
    orderQuantity >= 0.01 &&
    Number.isFinite(availableQuantity) &&
    orderQuantity <= availableQuantity;

  // Fetch product details
  useEffect(() => {
    let isMounted = true;

    async function loadProduct() {
      setLoading(true);
      setProduct(null);
      setError("");
      setCartMessage("");
      setSelectedBatchId("");
      setQty("1");

      try {
        const result = await getProduct(id);

        if (!isMounted) return;

        setProduct(result);

        const firstAvailable = DEMO_MODE
          ? null
          : (result.batches || []).find((batch) => {
              const quantity = Number(batch.availableQuantity);

              return (
                Boolean(batch.batchId || batch.id) &&
                Number.isFinite(quantity) &&
                quantity > 0
              );
            });

        setSelectedBatchId(
          firstAvailable
            ? String(
                firstAvailable.batchId || firstAvailable.id,
              )
            : "",
        );
      } catch (requestError) {
        if (!isMounted) return;

        setProduct(null);
        setError(
          requestError?.message || "Unable to load product details.",
        );
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    if (id) {
      loadProduct();
    }

    return () => {
      isMounted = false;
    };
  }, [id, dataVersion]);

  // Loading state
  if (loading) {
    return (
      <div className="container-page py-16">
        Loading product...
      </div>
    );
  }

  // Error state
  if (!product) {
    return (
      <div className="container-page py-16">
        <p className="text-red-600">
          {error || "Product not found."}
        </p>

        <Link
          href="/shop"
          className="mt-4 inline-block font-bold text-blue-800"
        >
          ← Back to shop
        </Link>
      </div>
    );
  }

  const pricePerTonne = Number(
    product.pricePerTonne || product.price_per_tonne || 0,
  );

  // Add selected batch to cart
  function handleAddToCart() {
    if (!selectedBatch || !quantityIsValid) {
      setCartMessage("Please select a batch and enter a valid quantity.");
      return;
    }

    const result = addToCart(
      {
        ...product,
        id: product.id || product._id,
        grade: selectedBatch.steelGrade,
        steelGrade: selectedBatch.steelGrade,
        batchId: String(
          selectedBatch.batchId || selectedBatch.id,
        ),
        batchCode: selectedBatch.batchCode,
        availableQuantity,
        pricePerTonne:
          product.pricePerTonne || product.price_per_tonne,
      },
      orderQuantity,
    );

    setCartMessage(
      result?.ok
        ? "Batch added to your cart."
        : result?.error || "Unable to add this batch to your cart.",
    );
  }

  return (
    <section className="container-page py-12">
      <Link
        className="text-sm font-bold text-blue-800"
        href="/shop"
      >
        ← Back to shop
      </Link>

      <div className="mt-6 grid gap-8 md:grid-cols-2">
        <div className="flex min-h-72 items-center justify-center rounded-3xl bg-gradient-to-br from-slate-100 to-blue-50 text-8xl">
          🏗️
        </div>

        <div>
          {/* Batch selection */}
          <label className="block text-sm font-bold text-blue-800">
            Select an available batch
            <span
              className="required-indicator"
              aria-hidden="true"
            >
              *
            </span>

            <select
              required
              className="field mt-2"
              value={selectedBatchId}
              disabled={availableBatches.length === 0}
              onChange={(event) => {
                setSelectedBatchId(event.target.value);
                setQty("1");
                setCartMessage("");
              }}
            >
              <option value="">
                No available batches
              </option>

              {availableBatches.map((batch) => {
                const batchId = String(
                  batch.batchId || batch.id,
                );

                return (
                  <option key={batchId} value={batchId}>
                    {batch.batchCode || batchId} ·{" "}
                    {batch.steelGrade || "Grade unavailable"} ·{" "}
                    {batch.availableQuantity} tonnes available
                  </option>
                );
              })}
            </select>
          </label>

          {/* Product details */}
          <h1 className="mt-4 text-3xl font-black">
            {product.name}
          </h1>

          <p className="muted mt-2">
            Manufacturer: {product.manufacturerName || "—"}
          </p>

          <p className="muted mt-3 leading-7">
            {product.description}
          </p>

          <p className="mt-4 text-sm font-semibold text-slate-700">
            Batch grade: {selectedBatch?.steelGrade || "—"}
          </p>

          <p className="text-sm text-slate-600">
            Available stock:{" "}
            {DEMO_MODE
              ? "Live inventory unavailable"
              : selectedBatch
                ? `${selectedBatch.availableQuantity} tonnes`
                : "Unavailable"}
          </p>

          {/* Price */}
          <p className="mt-6 text-sm text-slate-500">
            Price per tonne
          </p>

          <p className="text-3xl font-black">
            ₹{pricePerTonne.toLocaleString("en-IN")}
          </p>

          {/* Quantity */}
          <div className="mt-6 flex items-center gap-3">
            <label
              className="text-sm font-bold"
              htmlFor="qty"
            >
              Quantity (tonnes)
              <span
                className="required-indicator"
                aria-hidden="true"
              >
                *
              </span>
            </label>

            <input
              id="qty"
              className="field max-w-24"
              type="number"
              min="0.01"
              max={
                Number.isFinite(availableQuantity)
                  ? availableQuantity
                  : undefined
              }
              step="0.01"
              value={qty}
              onChange={(event) => {
                setQty(event.target.value);
                setCartMessage("");
              }}
            />
          </div>

          {/* Role-based actions */}
          {role === "buyer" ? (
            <button
              type="button"
              className="btn-primary mt-5 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!selectedBatch || !quantityIsValid}
              onClick={handleAddToCart}
            >
              Add selected batch to cart
            </button>
          ) : role === "manufacturer" ? (
            <Link
              href="/admin/products"
              className="btn-primary mt-5 inline-flex"
            >
              Manage products
            </Link>
          ) : (
            <Link
              href="/login"
              className="btn-primary mt-5 inline-flex"
            >
              Login to purchase
            </Link>
          )}

          {/* Cart feedback */}
          {role === "buyer" && cartMessage && (
            <p
              role="status"
              className="mt-3 text-sm font-semibold text-blue-900"
            >
              {cartMessage}
            </p>
          )}

          {/* Quantity validation */}
          {role === "buyer" &&
            selectedBatch &&
            !quantityIsValid && (
              <p
                role="alert"
                className="mt-2 text-sm text-red-700"
              >
                Enter a quantity between 0.01 and{" "}
                {selectedBatch.availableQuantity} tonnes.
              </p>
            )}

          {role === "buyer" && !selectedBatch && (
            <p className="mt-2 text-sm text-red-700">
              No batches are currently available for purchase.
            </p>
          )}
        </div>
      </div>

      {/* Registered batches */}
      <div className="mt-12">
        <h2 className="section-title mb-5">
          Registered batches
        </h2>

        <div className="grid gap-3">
          {batches.map((batch) => (
            <BatchCard
              key={batch.id || batch.batchCode}
              batch={batch}
              showInventory={!DEMO_MODE}
            />
          ))}
        </div>

        {batches.length === 0 && (
          <p className="muted">
            No batches have been registered for this product yet.
          </p>
        )}
      </div>
    </section>
  );
}
