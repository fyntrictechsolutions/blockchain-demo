"use client";

import { useEffect, useState } from "react";
import ProductCard from "../../../components/ProductCard";
import { getProducts } from "../../../services/productService";
import useDemoDataVersion from "../../../services/useDemoDataVersion";

export default function ShopPage() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const dataVersion = useDemoDataVersion();

  useEffect(() => {
    getProducts()
      .then(setProducts)
      .catch((error) => setError(error.message))
      .finally(() => setLoading(false));
  }, [dataVersion]);

  return (
    <section className="container-page py-12">
      <p className="font-bold uppercase tracking-widest text-blue-700">
        Our catalogue
      </p>
      <h1 className="section-title mt-2">Shop TMT steel bars</h1>
      <p className="muted mt-2">
        Compare grades, prices and registered batches.
      </p>

      {loading ? (
        <p className="py-12">Loading products...</p>
      ) : error ? (
        <p className="py-8 text-red-600">{error}</p>
      ) : products.length === 0 ? (
        <p className="py-12">No products available yet.</p>
      ) : (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((product) => (
            <ProductCard
              key={product.id || product._id}
              product={{ ...product, id: product.id || product._id }}
            />
          ))}
        </div>
      )}
    </section>
  );
}
