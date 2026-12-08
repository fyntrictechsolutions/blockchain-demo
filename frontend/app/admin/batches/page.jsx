"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { Copy, FileText, Upload } from "lucide-react";
import AdminToast from "../components/AdminToast";
import { AdminPageHeader } from "../components/AdminOrders";
import { DEMO_MODE } from "../../../services/dataMode";
import {
  getCatalogProducts,
  getRegisteredBatches,
  normalizeBatch,
  registerBatch,
} from "../../../services/productService";
import { getChainTransactionStatus } from "../../../services/chainTransactionService";
import { getAccessToken } from "../../../services/authService";
import useDemoDataVersion from "../../../services/useDemoDataVersion";

const MAX_CERTIFICATE_SIZE = 10 * 1024 * 1024;
const emptyForm = {
  productId: "",
  steelGrade: "",
  batchId: "",
  manufacturingDate: "",
  quantity: "",
};

function batchProductId(batch) {
  const relatedProduct =
    typeof batch.product === "object" ? batch.product : null;
  const productId =
    batch.productId ??
    batch.product_id ??
    relatedProduct?.id ??
    relatedProduct?._id ??
    batch.product;
  return productId === undefined || productId === null
    ? ""
    : String(productId);
}

function getBatchProduct(batch, products) {
  const productId = batchProductId(batch);
  const product = products.find((item) => item.id === productId);
  const relatedProduct =
    typeof batch.product === "object" ? batch.product : null;

  return {
    name:
      batch.product_name ||
      relatedProduct?.name ||
      product?.name ||
      "Steel product",
    manufacturer:
      batch.manufacturerName ||
      batch.manufacturer_name ||
      batch.product_company_name ||
      batch.product_brand ||
      batch.steel_brand ||
      relatedProduct?.manufacturerName ||
      relatedProduct?.manufacturer_name ||
      relatedProduct?.steelBrand ||
      relatedProduct?.steel_brand ||
      product?.manufacturerName ||
      product?.steelBrand ||
      "—",
    grade:
      batch.product_grade ||
      batch.steelGrade ||
      batch.steel_grade ||
      batch.grade ||
      "—",
  };
}

function getLocationSearch() {
  return typeof window === "undefined" ? "" : window.location.search;
}

function subscribeToLocationSearch(callback) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}

export default function AdminBatchesPage() {
  const [form, setForm] = useState(emptyForm);
  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);
  const [clearedProductFilter, setClearedProductFilter] = useState("");
  const [productsLoading, setProductsLoading] = useState(true);
  const [batchesLoading, setBatchesLoading] = useState(true);
  const [productError, setProductError] = useState("");
  const [batchError, setBatchError] = useState("");
  const [statusRefreshIssue, setStatusRefreshIssue] = useState(null);
  const [certificateFile, setCertificateFile] = useState(null);
  const [certificateHash, setCertificateHash] = useState("");
  const [hashing, setHashing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState({ message: "", type: "info" });
  const fileInput = useRef(null);
  const dataVersion = useDemoDataVersion();
  const locationSearch = useSyncExternalStore(
    subscribeToLocationSearch,
    getLocationSearch,
    () => "",
  );
  const requestedProductId =
    new URLSearchParams(locationSearch).get("productId") || "";
  const batchProductFilter =
    clearedProductFilter === requestedProductId ? "" : requestedProductId;

  useEffect(() => {
    let active = true;
    const token =
      getAccessToken();

    Promise.allSettled([
      getCatalogProducts(token),
      getRegisteredBatches(token),
    ]).then(([productResult, batchResult]) => {
      if (!active) return;

      if (productResult.status === "fulfilled") {
        setProducts(productResult.value);
        setProductError("");
        if (
          requestedProductId &&
          productResult.value.some(
            (product) => product.id === requestedProductId,
          )
        ) {
          setForm((current) => ({
            ...current,
            productId: requestedProductId,
            steelGrade: "",
          }));
        }
      } else {
        setProductError(productResult.reason.message);
      }

      if (batchResult.status === "fulfilled") {
        setBatches(batchResult.value);
        setBatchError("");
      } else {
        setBatchError(batchResult.reason.message);
      }

      setProductsLoading(false);
      setBatchesLoading(false);
    });

    return () => {
      active = false;
    };
  }, [dataVersion, requestedProductId]);

  const activeProducts = products.filter((product) => !product.archived);
  const visibleBatches = batchProductFilter
    ? batches.filter(
        (batch) => batchProductId(batch) === batchProductFilter,
      )
    : batches;
  const selectedProduct =
    activeProducts.find((product) => product.id === form.productId) || null;
  const activeGrades =
    selectedProduct?.availableGrades.filter((grade) => grade.active) || [];
  const selectedGrade =
    activeGrades.find((grade) => grade.id === form.steelGrade) || null;
  const dismissToast = () => setToast({ message: "", type: "info" });

  const showToast = (message, type = "info") => {
    setToast({ message, type });
  };

  const updateField = (event) => {
    const { name, value } = event.target;
    setForm((current) =>
      name === "productId"
        ? { ...current, productId: value, steelGrade: "" }
        : { ...current, [name]: value },
    );
  };

  const handleCertificateUpload = async (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    setCertificateFile(null);
    setCertificateHash("");
    dismissToast();
    if (!file) return;

    const isPdf = file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf || (file.type && file.type !== "application/pdf")) {
      showToast("Select a valid PDF quality certificate.", "error");
      input.value = "";
      return;
    }

    if (file.size === 0 || file.size > MAX_CERTIFICATE_SIZE) {
      showToast("The certificate must be non-empty and no larger than 10 MB.", "error");
      input.value = "";
      return;
    }

    try {
      setHashing(true);
      const signature = await file.slice(0, 5).text();
      if (signature !== "%PDF-") {
        throw new Error("The selected file does not contain a valid PDF signature.");
      }
      if (!window.crypto?.subtle) {
        throw new Error("Secure hashing is unavailable. Use HTTPS or localhost.");
      }

      const hashBuffer = await window.crypto.subtle.digest(
        "SHA-256",
        await file.arrayBuffer(),
      );
      const hashHex =
        "0x" +
        Array.from(new Uint8Array(hashBuffer))
          .map((byte) => byte.toString(16).padStart(2, "0"))
          .join("");

      setCertificateFile(file);
      setCertificateHash(hashHex);
      showToast("PDF validated and its local SHA-256 fingerprint generated.", "success");
    } catch (error) {
      showToast(error.message, "error");
      input.value = "";
    } finally {
      setHashing(false);
    }
  };

  const copyHash = async () => {
    try {
      await navigator.clipboard.writeText(certificateHash);
      showToast("Certificate hash copied to clipboard.", "success");
    } catch (error) {
      showToast(`Unable to copy the hash: ${error.message}`, "error");
    }
  };

  const resetForm = () => {
    setForm(emptyForm);
    setCertificateFile(null);
    setCertificateHash("");
    if (fileInput.current) fileInput.current.value = "";
    dismissToast();
  };

  const prepareBatch = async (event) => {
    event.preventDefault();
    dismissToast();

    if (!selectedProduct || !selectedGrade) {
      showToast("Select an active product and one of its available grades.", "error");
      return;
    }

    const batchCode = form.batchId.trim();
    if (
      batches.some(
        (batch) => batch.batchCode.toLowerCase() === batchCode.toLowerCase(),
      )
    ) {
      showToast("That Batch ID is already registered. Choose a unique ID.", "error");
      return;
    }

    if (!certificateFile || !certificateHash) {
      showToast("Select and validate a PDF quality certificate first.", "error");
      return;
    }

    const token = getAccessToken();
    if (!token) {
      showToast("Sign in before registering a batch.", "error");
      return;
    }

    const payload = new FormData();
    payload.append("batch_product", selectedProduct.id);
    payload.append("batch_code", batchCode);
    payload.append("batch_grade", selectedGrade.name);
    payload.append("batch_manufacturing_date", form.manufacturingDate);
    payload.append("batch_quantity", form.quantity);
    payload.append("certificate", certificateFile);

    setSaving(true);
    try {
      const response = await registerBatch(payload, token);
      const registeredBatch = response?.batch || response;

      setForm(emptyForm);
      setCertificateFile(null);
      setCertificateHash("");
      if (fileInput.current) fileInput.current.value = "";

      try {
        const latestBatches = await getRegisteredBatches(token);
        const alreadyListed = latestBatches.some(
          (batch) => batch.batchCode.toLowerCase() === batchCode.toLowerCase(),
        );
        if (
          !alreadyListed &&
          registeredBatch &&
          typeof registeredBatch === "object" &&
          (registeredBatch.batch_code || registeredBatch.batchCode)
        ) {
          latestBatches.unshift(normalizeBatch(registeredBatch));
        }
        setBatches(latestBatches);
        setBatchError("");
      } catch (error) {
        setBatchError(error.message);
        showToast(
          DEMO_MODE
            ? `The batch was saved in this browser, but the registered list could not be refreshed: ${error.message}`
            : `The API accepted the batch, but the registered list could not be refreshed: ${error.message}`,
          "warning",
        );
        return;
      }

      const txHash =
        registeredBatch?.tx_hash || registeredBatch?.transaction_hash;
      showToast(
        DEMO_MODE
          ? `Batch ${batchCode} saved in this browser (demo only). No blockchain transaction was submitted.`
          : txHash
            ? `Batch ${batchCode} registered. Transaction pending: ${txHash}`
            : `Batch ${batchCode} registered by the API. Blockchain confirmation was not included in its response.`,
        "success",
      );
    } catch (error) {
      showToast(error.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const productsAvailable = activeProducts.length > 0;
  const canRegister =
    productsAvailable &&
    Boolean(selectedProduct) &&
    Boolean(selectedGrade) &&
    !productsLoading &&
    !batchesLoading &&
    !productError &&
    !batchError;

  const pendingTransactions = batches.filter((batch) => {
    const txHash = batch.tx_hash || batch.transaction_hash || "";
    const status = String(
      batch.transaction_status ||
        batch.blockchain_status ||
        batch.tx_status ||
        batch.txStatus ||
        "",
    ).toUpperCase();
    return !DEMO_MODE && txHash && status === "PENDING";
  });
  const pendingTransactionSignature = pendingTransactions
    .map((batch) => batch.tx_hash || batch.transaction_hash)
    .sort()
    .join(",");

  useEffect(() => {
    if (!pendingTransactionSignature) {
      return undefined;
    }

    let active = true;
    const pendingHashes = pendingTransactionSignature.split(",");
    const refreshStatuses = async () => {
      const results = await Promise.all(
        pendingHashes.map(async (txHash) => {
          try {
            return {
              txHash,
              data: await getChainTransactionStatus(txHash, getAccessToken()),
            };
          } catch (error) {
            return { txHash, error };
          }
        }),
      );

      if (!active) return;
      const failure = results.find((result) => result.error);
      if (failure) {
        setStatusRefreshIssue({
          signature: pendingTransactionSignature,
          message: `Unable to refresh blockchain status: ${failure.error.message}`,
        });
      } else {
        setStatusRefreshIssue(null);
      }
      const statusByHash = new Map(
        results
          .filter((result) => result.data)
          .map((result) => [result.txHash, result.data]),
      );
      setBatches((current) =>
        current.map((batch) => {
          const txHash = batch.tx_hash || batch.transaction_hash || "";
          const result = statusByHash.get(txHash);
          if (!result) return batch;
          return {
            ...batch,
            transaction_status: result.status,
            blockchain_status: result.status,
            tx_status: result.status,
            txStatus: result.status,
            block_number: result.block_number,
            etherscan_url: result.etherscan_url,
          };
        }),
      );
    };

    void refreshStatuses();
    const intervalId = window.setInterval(() => {
      void refreshStatuses();
    }, 15000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [pendingTransactionSignature]);

  return (
    <>
      <AdminPageHeader
        title="Registered Batches"
        description="Register batches against saved products and view their passport QR codes."
      />

      <section
        id="register-batch"
        className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
      >
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-blue-100 p-3 text-blue-700">
            <Upload size={22} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-gray-900">
              Register Steel Batch
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              Product information is loaded from the saved Product Catalog;
              demo registrations remain in this browser.
            </p>
          </div>
        </div>

        {productsLoading || batchesLoading ? (
          <p className="mt-5 rounded-lg bg-blue-50 p-4 text-sm text-blue-800">
            Loading products and registered batches...
          </p>
        ) : null}

        {productError && (
          <p role="alert" className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-800">
            Unable to load the Product Catalog: {productError}
          </p>
        )}

        {batchError && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 p-4 text-sm text-red-800">
            Unable to load registered batches: {batchError} Batch registration
            is disabled until the API can check existing Batch IDs.
          </p>
        )}
        {statusRefreshIssue?.signature === pendingTransactionSignature && (
          <p role="status" className="mt-3 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
            {statusRefreshIssue.message}
          </p>
        )}

        {!productsLoading && (productError || !productsAvailable) && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
            <p>
              {productError
                ? `Product availability could not be verified. Check the ${DEMO_MODE ? "local demo catalog" : "API"} or add a product first.`
                : "No products available. Please add a product first."}
            </p>
            <Link
              href="/admin/products"
              className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700"
            >
              Add Product
            </Link>
          </div>
        )}

        <form onSubmit={prepareBatch} className="mt-6 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-sm font-medium text-gray-700 sm:col-span-2 lg:col-span-3">
              Select Product <span className="required-indicator" aria-hidden="true">*</span>
              <select
                required
                name="productId"
                value={form.productId}
                onChange={updateField}
                disabled={!productsAvailable || productsLoading || Boolean(productError)}
                className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-3 disabled:bg-gray-100"
              >
                <option value="">Choose a saved product</option>
                {activeProducts.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name || "Steel product"} –{" "}
                    {product.manufacturerName || "Manufacturer not provided"}
                  </option>
                ))}
              </select>
            </label>

            {selectedProduct && (
              <>
                <label className="text-sm font-medium text-gray-700">
                  Manufacturer
                  <input readOnly value={selectedProduct.manufacturerName || "—"} className="mt-1 w-full rounded-lg border border-gray-300 bg-gray-50 p-3 text-gray-600" />
                </label>
                <label className="text-sm font-medium text-gray-700 sm:col-span-2 lg:col-span-3">
                  Steel Grade <span className="required-indicator" aria-hidden="true">*</span>
                  <select
                    required
                    name="steelGrade"
                    value={form.steelGrade}
                    onChange={updateField}
                    disabled={!activeGrades.length}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-3 disabled:bg-gray-100"
                  >
                    <option value="">Choose a grade</option>
                    {activeGrades.map((grade) => (
                      <option key={grade.id} value={grade.id}>
                        {grade.name}
                      </option>
                    ))}
                  </select>
                  {!activeGrades.length && (
                    <p className="mt-1 text-xs text-amber-700">
                      This product has no active grades available for new batches.
                    </p>
                  )}
                </label>
                <label className="text-sm font-medium text-gray-700 sm:col-span-2 lg:col-span-3">
                  Product Description
                  <textarea
                    readOnly
                    rows="2"
                    value={selectedProduct.description}
                    placeholder="No description provided"
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-gray-50 p-3 text-gray-600"
                  />
                </label>
              </>
            )}

            <label className="text-sm font-medium text-gray-700">
              Batch ID <span className="required-indicator" aria-hidden="true">*</span>
              <input
                required
                name="batchId"
                value={form.batchId}
                onChange={updateField}
                placeholder="e.g. PM-2026-004"
                className="mt-1 w-full rounded-lg border border-gray-300 p-3"
              />
            </label>
            <label className="text-sm font-medium text-gray-700">
              Manufacturing Date <span className="required-indicator" aria-hidden="true">*</span>
              <input
                required
                type="date"
                name="manufacturingDate"
                value={form.manufacturingDate}
                onChange={updateField}
                className="mt-1 w-full rounded-lg border border-gray-300 p-3"
              />
            </label>
            <label className="text-sm font-medium text-gray-700">
              Quantity (Tonnes) <span className="required-indicator" aria-hidden="true">*</span>
              <input
                required
                min="0.01"
                step="0.01"
                type="number"
                name="quantity"
                value={form.quantity}
                onChange={updateField}
                placeholder="Enter quantity in tonnes"
                className="mt-1 w-full rounded-lg border border-gray-300 p-3"
              />
            </label>
          </div>

          <div>
            <label
              htmlFor="certificate-upload"
              className="mb-2 block text-sm font-semibold text-gray-700"
            >
              Quality Certificate (PDF) <span className="required-indicator" aria-hidden="true">*</span>
            </label>
            <input
              ref={fileInput}
              id="certificate-upload"
              type="file"
              accept=".pdf,application/pdf"
              required
              onChange={handleCertificateUpload}
              disabled={hashing || saving}
              className="w-full rounded-lg border border-gray-300 p-3 text-sm file:mr-4 file:rounded-lg file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
            />
            <p className="mt-2 text-xs text-gray-500">
              PDF only, maximum 10 MB. The certificate is stored with this batch;
              its blockchain transaction status is refreshed below.
            </p>
          </div>
          {DEMO_MODE && (
            <label className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              <input
                type="checkbox"
                name="is_test_batch"
                value="true"
                className="mt-1"
              />
              <span>
                Designate as a demo test batch. This enables local-only
                certificate modification; it does not verify blockchain state.
              </span>
            </label>
          )}

          {hashing && (
            <p className="rounded-lg bg-blue-50 p-4 text-sm text-blue-700">
              Validating the PDF and generating its SHA-256 fingerprint...
            </p>
          )}

          {certificateFile && certificateHash && (
            <div className="space-y-4 rounded-xl border border-green-200 bg-green-50 p-5">
              <div className="flex items-center gap-3">
                <FileText size={23} className="shrink-0 text-green-700" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-800">
                    {certificateFile.name}
                  </p>
                  <p className="text-xs text-gray-500">
                    {(certificateFile.size / 1024).toFixed(2)} KB
                  </p>
                </div>
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold text-gray-800">
                  Local SHA-256 Fingerprint
                </p>
                <div className="break-all rounded-lg border bg-white p-4 font-mono text-xs leading-6 text-gray-700">
                  {certificateHash}
                </div>
                <button
                  type="button"
                  onClick={copyHash}
                  className="mt-3 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  <Copy size={16} />
                  Copy Hash
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={!canRegister || saving || hashing}
              className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving
                ? "Registering batch..."
                : hashing
                  ? "Validating certificate..."
                  : "Prepare Batch"}
            </button>
            <button
              type="button"
              onClick={resetForm}
              disabled={saving}
              className="rounded-lg border border-gray-300 bg-white px-5 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
            >
              Reset
            </button>
          </div>
        </form>
      </section>

      <section
        id="registered-batches"
        className="mt-6 rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Registered Batches</h2>
            <p className="mt-2 text-sm text-gray-500">
              Records are loaded from the active data source. Each displayed grade is the
              historical grade selected when that batch was registered.
            </p>
          </div>
          {batchProductFilter && (
            <button
              type="button"
              onClick={() => setClearedProductFilter(requestedProductId)}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Clear product filter
            </button>
          )}
        </div>
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[1200px] text-left text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="p-3">Batch ID</th>
                <th className="p-3">Product</th>
                <th className="p-3">Manufacturer</th>
                <th className="p-3">Grade</th>
                <th className="p-3">Manufacturing Date</th>
                <th className="p-3">Original Quantity</th>
                <th className="p-3">Ordered Quantity</th>
                <th className="p-3">Available Quantity</th>
                <th className="p-3">Certificate Hash</th>
                <th className="p-3">Blockchain</th>
                <th className="p-3">Passport QR</th>
              </tr>
            </thead>
            <tbody>
              {batchesLoading ? (
                <tr>
                  <td colSpan="11" className="p-6 text-center text-gray-500">
                    Loading registered batches...
                  </td>
                </tr>
              ) : batchError ? (
                <tr>
                  <td colSpan="11" className="p-6 text-center text-red-700">
                    The registered batch list is unavailable.
                  </td>
                </tr>
              ) : visibleBatches.length === 0 ? (
                <tr>
                  <td colSpan="11" className="p-6 text-center text-gray-500">
                    {batchProductFilter
                      ? "No registered batches belong to this product yet."
                      : "No batches have been registered yet."}
                  </td>
                </tr>
              ) : (
                visibleBatches.map((batch) => {
                  const product = getBatchProduct(batch, products);
                  const code = batch.batchCode;
                  const passportPath = `/passport/${encodeURIComponent(code)}`;
                  const passportUrl =
                    typeof window === "undefined"
                      ? passportPath
                      : `${window.location.origin}${passportPath}`;
                  const txHash =
                    batch.tx_hash || batch.transaction_hash || "";
                  const blockchainStatus =
                    batch.transaction_status ||
                    batch.blockchain_status ||
                    batch.tx_status ||
                    batch.txStatus ||
                    (txHash ? "PENDING" : "Not submitted");
                  const certificateHash =
                    batch.certificate_hash ||
                    batch.document_hash ||
                    batch.certificateHash ||
                    "—";

                  return (
                    <tr key={batch.id} className="border-t align-top">
                      <td className="p-3 font-medium">{code}</td>
                      <td className="p-3">{product.name}</td>
                      <td className="p-3">{product.manufacturer}</td>
                      <td className="p-3">{product.grade}</td>
                      <td className="p-3">
                        {batch.manufacturing_date ||
                          batch.manufacturingDate ||
                          "—"}
                      </td>
                      <td className="p-3">
                        {batch.originalQuantity === undefined
                          ? "—"
                          : `${batch.originalQuantity} tonnes`}
                      </td>
                      <td className="p-3">
                        {batch.orderedQuantity === undefined
                          ? "—"
                          : `${batch.orderedQuantity} tonnes`}
                      </td>
                      <td className="p-3 font-semibold text-emerald-800">
                        {batch.availableQuantity === undefined
                          ? "—"
                          : `${batch.availableQuantity} tonnes`}
                      </td>
                      <td className="max-w-xs break-all p-3 font-mono text-xs">
                        {certificateHash}
                      </td>
                      <td className="p-3">
                        <span className="text-xs">{blockchainStatus}</span>
                        {txHash && (
                          <a
                            href={
                              batch.etherscan_url ||
                              `https://sepolia.etherscan.io/tx/${encodeURIComponent(txHash)}`
                            }
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 block break-all font-mono text-xs text-blue-700 hover:underline"
                          >
                            {txHash}
                          </a>
                        )}
                      </td>
                      <td className="p-3">
                        <Link
                          href={passportPath}
                          aria-label={`View passport for ${code}`}
                          className="inline-flex flex-col items-center gap-1 text-blue-700 hover:text-blue-900"
                        >
                          <QRCodeSVG value={passportUrl} size={72} />
                          <span className="text-xs font-semibold">View Passport</span>
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <AdminToast
        message={toast.message}
        type={toast.type}
        onDismiss={dismissToast}
      />
    </>
  );
}
