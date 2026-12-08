"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { Package, Plus, ShieldCheck } from "lucide-react";
import { DEMO_MODE } from "../services/dataMode";

export default function ProductCard({
  product,
  onAddToCart,
  onVerifyBatch,
  verifyingBatchCode = "",
}) {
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
  const quantityValue = batches.reduce((total, batch) => {
    const quantity = Number(
      batch.availableQuantity ?? batch.batch_available_quantity,
    );
    return Number.isFinite(quantity) && quantity > 0 ? total + quantity : total;
  }, 0);
  const priceValue = product.pricePerTonne ?? product.price_per_tonne ?? product.price;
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
            {grades?.length
              ? grades.join(", ")
              : Array.isArray(product.availableGrades)
                ? "No active grades"
                : product.grade || "Grade unavailable"}
          </span>
          <span className="flex items-center gap-1 text-xs font-semibold text-slate-600">
            <ShieldCheck size={15} />
            {DEMO_MODE ? "Demo catalog" : "Catalog record"}
          </span>
        </div>
        <h3 className="mt-3 text-lg font-bold">{product.name}</h3>
        {product.manufacturerName && (
          <p className="mt-1 text-sm font-medium text-slate-600">
            Manufacturer: {product.manufacturerName}
          </p>
        )}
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
            <p className="text-xs text-slate-500">Available quantity</p>
            <p className="mt-1 text-sm font-bold">
              {DEMO_MODE
                ? "Live inventory unavailable"
                : !batches.length || !Number.isFinite(quantityValue)
                ? "Not available"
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
            ? `${batches.length} registered batch${batches.length === 1 ? "" : "es"}`
            : "No registered batch details provided"}
        </p>
        {batches.length > 0 && (
          <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
            <h4 className="text-sm font-bold text-slate-800">
              Available registered batches
            </h4>
            {batches.map((batch) => {
              const code = batch.batchCode || batch.batch_code;
              const transactionStatus =
                batch.blockchain_status ||
                batch.transaction_status ||
                batch.tx_status ||
                "not reported";
              const verificationStatus = batch.verificationStatus || "not_checked";
              const verificationStyle =
                verificationStatus === "verified"
                  ? "bg-emerald-100 text-emerald-800"
                  : verificationStatus === "altered" ||
                      verificationStatus === "error"
                    ? "bg-red-100 text-red-800"
                    : "bg-amber-100 text-amber-800";
              const quantity =
                batch.availableQuantity ?? batch.batch_available_quantity;
              const grade =
                batch.steelGrade ||
                batch.steel_grade ||
                batch.batch_grade ||
                product.steelGrade ||
                product.grade ||
                "";
              const batchId = batch.batchId || batch.id || batch.batch_id;
              const canOrder =
                !DEMO_MODE &&
                Number.isFinite(Number(quantity)) &&
                Number(quantity) > 0 &&
                Boolean(batchId);

              return (
                <div
                  key={batch.id || code}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-800">
                      {code || "Batch ID unavailable"}
                    </span>
                    <span className="rounded-full bg-blue-100 px-2 py-1 text-xs font-semibold capitalize text-blue-900">
                      Registration: {String(transactionStatus).replaceAll("_", " ")}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Grade: {grade || "—"} · Available now:{" "}
                    {DEMO_MODE
                      ? "unavailable in demo mode"
                      : quantity !== undefined && quantity !== null && quantity !== ""
                        ? `${quantity} tonnes`
                        : "unavailable"}
                    {batch.manufacturing_date
                      ? ` · ${batch.manufacturing_date}`
                      : ""}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`rounded-full px-2 py-1 text-xs font-semibold ${verificationStyle}`}
                    >
                      {DEMO_MODE
                        ? "Demo only — not verified"
                        : verificationStatus === "verified"
                          ? "Certificate verified"
                          : verificationStatus === "altered"
                            ? "Certificate mismatch"
                            : verificationStatus === "error"
                              ? "Verification failed"
                              : "Not checked"}
                    </span>
                    <div className="flex items-center gap-3">
                      {onAddToCart && (
                        <button
                          type="button"
                          onClick={() =>
                            onAddToCart(
                              {
                                ...product,
                                grade,
                                steelGrade: grade,
                                batchId: String(batchId || ""),
                                batchCode: code,
                                availableQuantity: Number(quantity),
                              },
                              batch,
                            )
                          }
                          disabled={!canOrder}
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-900 px-3 py-2 text-xs font-semibold text-blue-900 transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Plus size={14} />
                          {DEMO_MODE
                            ? "Live inventory required"
                            : canOrder
                              ? "Add this batch"
                              : "Out of stock"}
                        </button>
                      )}
                      {onVerifyBatch && code && (
                      <button
                        type="button"
                        onClick={() => onVerifyBatch(batch)}
                        disabled={DEMO_MODE || verifyingBatchCode === code}
                        className="text-xs font-semibold text-blue-800 underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:text-slate-400"
                      >
                        {verifyingBatchCode === code
                          ? "Checking..."
                          : DEMO_MODE
                            ? "Verification unavailable"
                            : "Verify certificate"}
                      </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </article>
  );
}
