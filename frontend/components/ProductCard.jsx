"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { Package, ShieldCheck } from "lucide-react";
import { DEMO_MODE } from "../services/dataMode";

export default function ProductCard({ product }) {
  const [imageError, setImageError] = useState(false);
  const grades = product.availableGrades
    ?.filter((grade) => grade.active !== false)
    .map((grade) => grade.name)
    .filter(Boolean);
  const batches = Array.isArray(product.batches) ? product.batches : [];
  const imageValue =
    product.imageUrl ||
    product.image_url ||
    product.product_image_url ||
    product.product_image ||
    product.image ||
    "";
  const imageUrl =
    typeof imageValue === "string" ? imageValue : imageValue?.url || "";
  const explicitQuantity =
    product.availableQuantity ??
    product.available_quantity ??
    product.quantity_available ??
    product.stock_quantity ??
    product.stockQuantity;
  const hasExplicitQuantity =
    explicitQuantity !== undefined &&
    explicitQuantity !== null &&
    explicitQuantity !== "";
  const batchQuantity = batches.reduce((total, batch) => {
    const quantity = Number(batch.quantity ?? batch.batch_quantity);
    return Number.isFinite(quantity) && quantity > 0 ? total + quantity : total;
  }, 0);
  const quantityValue =
    hasExplicitQuantity
      ? Number(explicitQuantity)
      : batchQuantity > 0
        ? batchQuantity
        : null;
  const quantityLabel =
    hasExplicitQuantity
      ? "Available quantity"
      : "Registered quantity";
  const priceValue = product.pricePerTonne ?? product.price_per_tonne ?? product.price;
  const batchCode = batches[0]?.batchCode || batches[0]?.batch_code;

  return (
    <article className="card overflow-hidden">
      <div className="relative flex h-44 items-center justify-center overflow-hidden bg-gradient-to-br from-slate-100 via-blue-50 to-slate-200">
        {imageUrl && !imageError ? (
          <Image
            src={imageUrl}
            alt={product.name ? `${product.name} steel product` : "Steel product"}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            unoptimized
            className="object-cover"
            onError={() => setImageError(true)}
          />
        ) : (
          <div
            aria-hidden="true"
            className="grid w-3/4 rotate-[-8deg] gap-3"
          >
            {[0, 1, 2, 3].map((item) => (
              <span
                key={item}
                className="h-3 rounded-full bg-gradient-to-r from-slate-400 via-white to-slate-500 shadow-md"
              />
            ))}
            <span className="absolute left-1/3 top-0 h-full w-3 rotate-[8deg] rounded-sm bg-amber-400/90 shadow" />
          </div>
        )}
      </div>
      <div className="p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">
            {grades?.length ? grades.join(", ") : product.grade || "Grade unavailable"}
          </span>
          <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700">
            <ShieldCheck size={15} />
            {DEMO_MODE ? "Demo data" : "Batch records"}
          </span>
        </div>
        <h3 className="mt-3 text-lg font-bold">{product.name}</h3>
        <p className="muted mt-1 text-sm">{product.description}</p>
        <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
          <div>
            <p className="text-xs text-slate-500">Price per tonne</p>
            <p className="mt-1 text-base font-black">
              {priceValue === undefined || priceValue === null || priceValue === ""
                ? "Not listed"
                : `₹${Number(priceValue).toLocaleString("en-IN")}`}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">
              {quantityValue === null ? "Quantity" : quantityLabel}
            </p>
            <p className="mt-1 text-sm font-bold">
              {quantityValue === null || !Number.isFinite(quantityValue)
                ? "Not provided"
                : `${quantityValue.toLocaleString("en-IN")} tonnes`}
            </p>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3">
          <Link
            className="btn-primary text-sm"
            href={`/products/${product.id}`}
          >
            View details
          </Link>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          <Package className="mr-1 inline" size={14} />
          {batches.length
            ? `${batches.length} registered batch${batches.length === 1 ? "" : "es"}${batchCode ? ` · ${batchCode}` : ""}`
            : "No registered batch details provided"}
        </p>
      </div>
    </article>
  );
}
