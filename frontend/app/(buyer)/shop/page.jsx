"use client";

import { useEffect, useMemo, useState } from "react";
import ProductCard from "../../../components/ProductCard";
import AdminToast from "../../admin/components/AdminToast";
import { useCart } from "../../../context/CartContext";
import { DEMO_MODE } from "../../../services/dataMode";
import { getPassport } from "../../../services/orderService";
import {
  getProducts,
  getRegisteredBatches,
} from "../../../services/productService";

import { verifyPassportCertificate } from "../../../services/passportVerification";
import useDemoDataVersion from "../../../services/useDemoDataVersion";


function getCertificateUrl(batch, response) {
  const certificate =
    batch?.certificate ||
    response?.certificate ||
    batch?.quality_certificate ||
    response?.quality_certificate;

  return (
    batch?.certificate_url ||
    response?.certificate_url ||
    batch?.quality_certificate_url ||
    response?.quality_certificate_url ||
    certificate?.file_url ||
    certificate?.url ||
    (typeof certificate === "string" ? certificate : "")
  );
}


function getProductBatches(products, batches) {
  const batchesByProduct = new Map();
  for (const batch of batches) {
    const productId = String(batch.productId || batch.product_id || "");
    if (!productId) continue;
    const current = batchesByProduct.get(productId) || [];
    current.push({ ...batch, verificationStatus: "not_checked" });
    batchesByProduct.set(productId, current);
  }

  return products.map((product) => ({
    ...product,
    batches:
      batchesByProduct.get(String(product.id)) ||
      (Array.isArray(product.batches) ? product.batches : []),
  }));
}

function getActiveGrades(product) {
  if (!Array.isArray(product.availableGrades)) {
    return [product.steelGrade || product.grade].filter(Boolean);
  }
  return product.availableGrades
    .filter((grade) => grade.active !== false)
    .map((grade) => grade.name)
    .filter(Boolean);
}

export default function ShopPage() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [batchError, setBatchError] = useState("");
  const [search, setSearch] = useState("");
  const [gradeFilter, setGradeFilter] = useState("");
  const [verifyingBatchCode, setVerifyingBatchCode] = useState("");
  const [toast, setToast] = useState({ message: "", type: "info" });
  const { addToCart } = useCart();
  const dataVersion = useDemoDataVersion();

  useEffect(() => {
    let active = true;

    Promise.allSettled([getProducts(), getRegisteredBatches()])
      .then(([productResult, batchResult]) => {
        if (!active) return;
        if (productResult.status === "rejected") {
          setError(productResult.reason.message);
          setProducts([]);
          return;
        }
        setError("");

        const batches =
          batchResult.status === "fulfilled" ? batchResult.value : [];
        if (batchResult.status === "rejected") {
          setBatchError(batchResult.reason.message);
        } else {
          setBatchError("");
        }
        setProducts(getProductBatches(productResult.value, batches));
      })
      .catch((loadError) => {
        if (active) {
          setProducts([]);
          setError(loadError.message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dataVersion]);

  const grades = useMemo(
    () =>
      Array.from(
        new Set(
          products.flatMap(getActiveGrades),
        ),
      )
        .filter(Boolean)
        .sort(),
    [products],
  );

  const visibleProducts = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return products.filter((product) => {
      const productGrades = getActiveGrades(product);
      const matchesGrade =
        !gradeFilter || productGrades.includes(gradeFilter);
      const matchesSearch =
        !normalizedSearch ||
        [product.name, product.steelBrand, product.description, ...productGrades]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(normalizedSearch));
      return matchesGrade && matchesSearch;
    });
  }, [products, search, gradeFilter]);

  const dismissToast = () => setToast({ message: "", type: "info" });

  const handleAddToCart = (product, batch) => {
    const result = addToCart(product, 1);
    if (!result.ok) {
      setToast({ message: result.error, type: "error" });
      return;
    }
    setToast({
      message: `${batch.batchCode || batch.batch_code} added to your cart.`,
      type: "success",
    });
  };

  const setBatchVerificationStatus = (batchCode, status) => {
    setProducts((current) =>
      current.map((product) => ({
        ...product,
        batches: (product.batches || []).map((batch) =>
          (batch.batchCode || batch.batch_code) === batchCode
            ? { ...batch, verificationStatus: status }
            : batch,
        ),
      })),
    );
  };

 
const verifyBatch = async (batch) => {
  const batchCode = batch.batchCode || batch.batch_code;

  if (DEMO_MODE) {
    setToast({
      message: "Demo data cannot be verified against Sepolia.",
      type: "warning",
    });
    return;
  }

  setVerifyingBatchCode(batchCode);
  setBatchVerificationStatus(batchCode, "not_checked");

  try {
    // Step 1: Get public passport information
    const response = await getPassport(batchCode);

    console.log("PUBLIC PASSPORT API RESPONSE:", response);

    const passport = response?.batch || response;
    const details = passport?.batch || passport;

    // Step 2: Get certificate PDF URL
    const certificateUrl = getCertificateUrl(details, response);

    console.log("CERTIFICATE URL:", certificateUrl);

    if (!certificateUrl) {
      throw new Error("Certificate PDF URL was not provided by the passport API.");
    }

    // Step 3: Verify certificate against Sepolia
    const result = await verifyPassportCertificate(
      batchCode,
      certificateUrl
    );

    console.log("CERTIFICATE VERIFICATION RESULT:", result);

    // Step 4: Update verification status
    setBatchVerificationStatus(batchCode, result.status);

    setToast({
      message:
        result.status === "verified"
          ? `Certificate for ${batchCode} matches the Sepolia contract hash.`
          : `Certificate for ${batchCode} does not match the Sepolia contract hash.`,
      type: result.status === "verified" ? "success" : "error",
    });

  } catch (verificationError) {
    console.error("CERTIFICATE VERIFICATION ERROR:", verificationError);

    setBatchVerificationStatus(batchCode, "error");

    setToast({
      message: verificationError.message,
      type: "error",
    });

  } finally {
    setVerifyingBatchCode("");
  }
};


  return (
    <section className="container-page py-10 sm:py-12">
      <div className="rounded-2xl bg-slate-950 px-6 py-8 text-white sm:px-8">
        <p className="font-bold uppercase tracking-widest text-blue-200">
          ProofMesh Mart catalogue
        </p>
        <h1 className="section-title mt-2 text-white">Shop TMT steel bars</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-300">
          Compare steel grades and prices, explore registered batches, and
          verify certificate hashes against Sepolia when available.
        </p>
      </div>

      <div className="mt-6 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-[1fr_240px]">
        <label className="text-sm font-semibold text-slate-700">
          Search products
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search product, brand, or grade"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal"
          />
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Steel grade
          <select
            value={gradeFilter}
            onChange={(event) => setGradeFilter(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal"
          >
            <option value="">All grades</option>
            {grades.map((grade) => (
              <option key={grade} value={grade}>
                {grade}
              </option>
            ))}
          </select>
        </label>
      </div>

      {loading ? (
        <p className="py-12 text-center text-slate-600">Loading products...</p>
      ) : error ? (
        <p role="alert" className="mt-6 rounded-lg bg-red-50 p-4 text-red-800">
          Unable to load products: {error}
        </p>
      ) : (
        <>
          {batchError && (
            <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              Product records are available, but registered batches could not be
              loaded: {batchError}
            </p>
          )}
          {visibleProducts.length === 0 ? (
            <p className="muted py-12 text-center">
              {products.length
                ? "No products match your search and grade filters."
                : "No products available yet."}
            </p>
          ) : (
            <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleProducts.map((product) => (
                <ProductCard
                  key={product.id || product._id}
                  product={product}
                  onAddToCart={handleAddToCart}
                  onVerifyBatch={verifyBatch}
                  verifyingBatchCode={verifyingBatchCode}
                />
              ))}
            </div>
          )}
        </>
      )}

      <AdminToast
        message={toast.message}
        type={toast.type}
        onDismiss={dismissToast}
      />
    </section>
  );
}
