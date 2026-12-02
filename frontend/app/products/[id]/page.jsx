"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import BatchCard from "../../../components/BatchCard";
import { useCart } from "../../../context/CartContext";
import { getProduct } from "../../../services/productService";
import useDemoDataVersion from "../../../services/useDemoDataVersion";
import useAuth from "../../../services/useAuth";

export default function ProductDetailsPage() {
  const { id } = useParams();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [qty, setQty] = useState(1);
  const [gradeSelection, setGradeSelection] = useState({
    productId: "",
    grade: "",
  });
  const [error, setError] = useState("");
  const { addToCart } = useCart();
  const { role } = useAuth();
  const dataVersion = useDemoDataVersion();
  const selectedGrade =
    product &&
    gradeSelection.productId === String(product.id) &&
    product.availableGrades?.some(
      (grade) =>
        grade.active !== false && grade.name === gradeSelection.grade,
    )
      ? gradeSelection.grade
      : "";

  useEffect(() => {
    getProduct(id)
      .then((result) => {
        setProduct(result);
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
            Available steel grades
            <select
              required
              className="field mt-2"
              value={selectedGrade}
              onChange={(event) =>
                setGradeSelection({
                  productId: String(product.id),
                  grade: event.target.value,
                })
              }
            >
              <option value="">Select a grade</option>
              {(product.availableGrades || [])
                .filter((grade) => grade.active !== false)
                .map((grade) => (
                  <option key={grade.id} value={grade.name}>
                    {grade.name}
                  </option>
                ))}
            </select>
          </label>
          <h1 className="mt-4 text-3xl font-black">{product.name}</h1>
          <p className="muted mt-2">{product.steelBrand}</p>
          <p className="muted mt-3 leading-7">{product.description}</p>
          <p className="mt-6 text-sm text-slate-500">Price per tonne</p>
          <p className="text-3xl font-black">
            ₹
            {Number(
              product.pricePerTonne || product.price_per_tonne || 0,
            ).toLocaleString("en-IN")}
          </p>

          <div className="mt-6 flex items-center gap-3">
            <label className="text-sm font-bold" htmlFor="qty">
              Quantity (tonnes)
            </label>
            <input
              id="qty"
              className="field max-w-24"
              type="number"
              min="1"
              value={qty}
              onChange={(event) =>
                setQty(Math.max(1, Number(event.target.value) || 1))
              }
            />
          </div>

          {role === "buyer" ? (
            <button
              className="btn-primary mt-5"
              disabled={!selectedGrade}
              onClick={() =>
                addToCart(
                  {
                    ...product,
                    id: product.id || product._id,
                    grade: selectedGrade,
                    pricePerTonne:
                      product.pricePerTonne || product.price_per_tonne,
                  },
                  qty,
                )
              }
            >
              Add selected grade to cart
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
        </div>
      </div>

      <div className="mt-12">
        <h2 className="section-title mb-5">Registered batches</h2>
        <div className="grid gap-3">
          {(product.batches || []).map((batch) => (
            <BatchCard key={batch.id || batch.batchCode} batch={batch} />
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
