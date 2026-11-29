import Link from "next/link";
import { Package, ShieldCheck } from "lucide-react";
import { DEMO_MODE } from "../services/dataMode";

export default function ProductCard({ product }) {
  const grades = product.availableGrades
    ?.filter((grade) => grade.active !== false)
    .map((grade) => grade.name)
    .filter(Boolean);

  return (
    <article className="card overflow-hidden">
      <div className="flex h-44 items-center justify-center bg-gradient-to-br from-slate-100 to-blue-50">
        <div className="text-7xl">🏗️</div>
      </div>
      <div className="p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">
            {grades?.length ? grades.join(", ") : product.grade || "Grade unavailable"}
          </span>
          <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700">
            <ShieldCheck size={15} /> {DEMO_MODE ? "Passport demo" : "Batch passport"}
          </span>
        </div>
        <h3 className="mt-3 text-lg font-bold">{product.name}</h3>
        <p className="muted mt-1 text-sm">{product.description}</p>
        <div className="mt-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500">Price per tonne</p>
            <p className="text-lg font-black">
              ₹{Number(product.pricePerTonne).toLocaleString("en-IN")}
            </p>
          </div>
          <Link
            className="btn-primary text-sm"
            href={`/products/${product.id}`}
          >
            View details
          </Link>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          <Package className="mr-1 inline" size={14} />
          {product.batches?.length || 0} registered batches
        </p>
      </div>
    </article>
  );
}
