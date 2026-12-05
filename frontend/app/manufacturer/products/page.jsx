
"use client";

import { Fragment, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Plus,
  X,
  Eye,
  Pencil,
  Tags,
  Archive,
  PackagePlus,
} from "lucide-react";

import AdminToast from "../components/AdminToast";
import { AdminPageHeader } from "../components/AdminOrders";
import useDemoDataVersion from "../../../services/useDemoDataVersion";

import {
  archiveProduct,
  createProduct,
  getCatalogProducts,
  getRegisteredBatches,
  normalizeProduct,
  updateProduct,
} from "../../../services/productService";

import { getAccessToken } from "../../../services/authService";
import { DEMO_MODE } from "../../../services/dataMode";

const emptyProduct = {
  name: "",
  steelBrand: "",
  availableGrades: [],
  description: "",
  pricePerTonne: "",
};

function getLocationSearch() {
  return typeof window === "undefined" ? "" : window.location.search;
}

function subscribeToLocationSearch(callback) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}

function gradePayload(grade) {
  return {
    ...(grade.id && grade.id !== grade.name ? { id: grade.id } : {}),
    grade: grade.name,
    is_active: grade.active,
  };
}

export default function AdminProductsPage() {
  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [batchLoadError, setBatchLoadError] = useState("");

  const [search, setSearch] = useState("");
  const [gradeFilter, setGradeFilter] = useState("");

  const [showForm, setShowForm] = useState(null);
  const [form, setForm] = useState(emptyProduct);
  const [newProductGrade, setNewProductGrade] = useState("");

  const [saving, setSaving] = useState(false);
  const [archivingId, setArchivingId] = useState("");

  const [editingProductId, setEditingProductId] = useState("");
  const [editorMode, setEditorMode] = useState("");
  const [editForm, setEditForm] = useState(null);

  const [newManagedGrade, setNewManagedGrade] = useState("");
  const [savingGrades, setSavingGrades] = useState(false);

  const [toast, setToast] = useState({
    message: "",
    type: "info",
  });

  const dataVersion = useDemoDataVersion();

  const locationSearch = useSyncExternalStore(
    subscribeToLocationSearch,
    getLocationSearch,
    () => "",
  );

  const openCreateShortcut =
    new URLSearchParams(locationSearch).get("action") === "create";

  const isFormOpen = showForm ?? openCreateShortcut;

  useEffect(() => {
    let active = true;

    const token = getAccessToken();

    Promise.allSettled([
      getCatalogProducts(token),
      getRegisteredBatches(token),
    ])
      .then(([catalogResult, batchesResult]) => {
        if (!active) return;

        if (catalogResult.status === "fulfilled") {
          setProducts(catalogResult.value);
          setLoadError("");
        } else {
          setLoadError(catalogResult.reason.message);
        }

        if (batchesResult.status === "fulfilled") {
          setBatches(batchesResult.value);
          setBatchLoadError("");
        } else {
          setBatches([]);
          setBatchLoadError(batchesResult.reason.message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dataVersion]);

  const gradeOptions = Array.from(
    new Set(
      products.flatMap((product) =>
        product.availableGrades
          .filter((grade) => grade.active)
          .map((grade) => grade.name),
      ),
    ),
  ).sort();

  const filteredProducts = products.filter((product) => {
    const productGrades = product.availableGrades
      .filter((grade) => grade.active)
      .map((grade) => grade.name);

    const normalizedSearch = search.trim().toLowerCase();

    const matchesSearch =
      !normalizedSearch ||
      [
        product.name,
        product.steelBrand,
        product.description,
        ...productGrades,
      ]
        .filter(Boolean)
        .some((value) =>
          String(value).toLowerCase().includes(normalizedSearch),
        );

    return (
      matchesSearch &&
      (!gradeFilter || productGrades.includes(gradeFilter))
    );
  });

  const getBatchCount = (productId) =>
    batches.filter(
      (batch) => String(batch.productId) === String(productId),
    ).length;

  const dismissToast = () =>
    setToast({ message: "", type: "info" });

  const updateField = (event) => {
    setForm((current) => ({
      ...current,
      [event.target.name]: event.target.value,
    }));
  };

  const addProductGrade = () => {
    const grade = newProductGrade.trim();

    if (!grade) {
      setToast({
        message: "Enter a grade before adding it.",
        type: "error",
      });
      return;
    }

    if (!DEMO_MODE && form.availableGrades.length > 0) {
      setToast({
        message:
          "The product API stores one grade per product. Create a separate product for each grade.",
        type: "error",
      });
      return;
    }

    if (
      form.availableGrades.some(
        (item) => item.toLowerCase() === grade.toLowerCase(),
      )
    ) {
      setToast({
        message: `${grade} is already in this product's grade list.`,
        type: "error",
      });
      return;
    }

    setForm((current) => ({
      ...current,
      availableGrades: [...current.availableGrades, grade],
    }));

    setNewProductGrade("");
    dismissToast();
  };

  const addProduct = async (event) => {
    event.preventDefault();

    if (!form.availableGrades.length) {
      setToast({
        message: "Add at least one available steel grade.",
        type: "error",
      });
      return;
    }

    if (!DEMO_MODE && form.availableGrades.length > 1) {
      setToast({
        message:
          "The product API stores one grade per product. Create a separate product for each grade.",
        type: "error",
      });
      return;
    }

    const pricePerTonne = Number(form.pricePerTonne);

    if (!Number.isFinite(pricePerTonne) || pricePerTonne <= 0) {
      setToast({
        message: "Enter a valid price per tonne greater than zero.",
        type: "error",
      });
      return;
    }

    setSaving(true);
    dismissToast();

    try {
      const token = getAccessToken();

      if (!token) {
        throw new Error("Sign in before adding a product.");
      }

      const created = await createProduct(
        {
          product_name: form.name.trim(),
          product_grade: form.availableGrades[0],
          product_price_per_tonne: pricePerTonne,
          product_description: form.description.trim(),
        },
        token,
      );

      setForm(emptyProduct);
      setNewProductGrade("");
      setShowForm(false);

      try {
        const catalog = await getCatalogProducts(token);
        const savedProduct = created?.product || created;

        const savedId =
          savedProduct?.id ??
          savedProduct?._id ??
          savedProduct?.product_id ??
          savedProduct?.productId;

        if (
          savedId !== undefined &&
          savedId !== null &&
          !catalog.some(
            (product) => product.id === String(savedId),
          )
        ) {
          catalog.unshift(normalizeProduct(savedProduct));
        }

        setProducts(catalog);
        setLoadError("");

        setToast({
          message: "Product saved to the Product Catalog.",
          type: "success",
        });
      } catch (error) {
        const savedProduct = created?.product || created;

        if (savedProduct && typeof savedProduct === "object") {
          try {
            const normalized = normalizeProduct(savedProduct);

            setProducts((current) => [
              normalized,
              ...current.filter(
                (product) => product.id !== normalized.id,
              ),
            ]);
          } catch {
            setLoadError(error.message);
          }
        } else {
          setLoadError(error.message);
        }

        setToast({
          message: `Product was saved, but the catalog could not be refreshed: ${error.message}`,
          type: "warning",
        });
      }
    } catch (error) {
      setToast({
        message: error.message,
        type: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const openEditor = (product, mode) => {
    setEditingProductId(product.id);
    setEditorMode(mode);

    setEditForm({
      name: product.name,
      steelBrand: product.steelBrand,
      description: product.description,
      pricePerTonne: product.pricePerTonne,
    });

    setNewManagedGrade("");
    setShowForm(false);
    dismissToast();
  };

  const saveProductChanges = async (event) => {
    event.preventDefault();

    const product = products.find(
      (item) => item.id === editingProductId,
    );

    if (!product || !editForm) return;

    setSaving(true);
    dismissToast();

    try {
      const token = getAccessToken();

      if (!token) {
        throw new Error("Sign in before editing a product.");
      }

      await updateProduct(
        product.id,
        {
          name: editForm.name.trim(),
          steel_brand: editForm.steelBrand.trim(),
          description: editForm.description.trim(),
          price_per_tonne: Number(editForm.pricePerTonne),
        },
        token,
      );

      try {
        setProducts(await getCatalogProducts(token));
        setLoadError("");

        setEditingProductId("");
        setEditorMode("");

        setToast({
          message: "Product details updated.",
          type: "success",
        });
      } catch (error) {
        setToast({
          message: `Product details were updated, but the catalog could not be refreshed: ${error.message}`,
          type: "warning",
        });
      }
    } catch (error) {
      setToast({
        message: error.message,
        type: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const saveGrades = async (product, grades, successMessage) => {
    setSavingGrades(true);
    dismissToast();

    try {
      const token = getAccessToken();

      if (!token) {
        throw new Error("Sign in before managing product grades.");
      }

      await updateProduct(
        product.id,
        {
          available_grades: grades.map(gradePayload),
        },
        token,
      );

      try {
        setProducts(await getCatalogProducts(token));
        setLoadError("");

        setToast({
          message: successMessage,
          type: "success",
        });
      } catch (error) {
        setToast({
          message: `The grade change was saved, but the catalog could not be refreshed: ${error.message}`,
          type: "warning",
        });
      }

      return true;
    } catch (error) {
      setToast({
        message: error.message,
        type: "error",
      });

      return false;
    } finally {
      setSavingGrades(false);
    }
  };

  const addManagedGrade = (product) => {
    const name = newManagedGrade.trim();

    if (!name) {
      setToast({
        message: "Enter a grade before adding it.",
        type: "error",
      });
      return;
    }

    if (
      product.availableGrades.some(
        (grade) => grade.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      setToast({
        message: `${name} already exists on this product. Reactivate it if needed.`,
        type: "error",
      });
      return;
    }

    saveGrades(
      product,
      [
        ...product.availableGrades,
        { id: name, name, active: true },
      ],
      `${name} added to ${product.name}.`,
    ).then((saved) => {
      if (saved) setNewManagedGrade("");
    });
  };

  const setGradeActive = (product, selectedGrade, active) => {
    const grades = product.availableGrades.map((grade) =>
      grade.id === selectedGrade.id
        ? { ...grade, active }
        : grade,
    );

    saveGrades(
      product,
      grades,
      `${selectedGrade.name} ${active ? "activated" : "deactivated"}.`,
    );
  };

  const archiveSavedProduct = async (product) => {
    setArchivingId(product.id);
    dismissToast();

    try {
      const token = getAccessToken();

      if (!token) {
        throw new Error("Sign in before archiving a product.");
      }

      await archiveProduct(product.id, token);

      setProducts((current) =>
        current.map((item) =>
          item.id === product.id
            ? { ...item, archived: true }
            : item,
        ),
      );

      try {
        setProducts(await getCatalogProducts(token));
        setLoadError("");

        setToast({
          message:
            "Product archived. Existing batch references are unchanged.",
          type: "success",
        });
      } catch (error) {
        setToast({
          message: `Product was archived, but the catalog could not be refreshed: ${error.message}`,
          type: "warning",
        });
      }
    } catch (error) {
      setToast({
        message: error.message,
        type: "error",
      });
    } finally {
      setArchivingId("");
    }
  };

  return (
    <>
      <AdminPageHeader
        title="Products"
        description="Manage the saved steel product catalog."
      />

      <section className="w-full min-w-0 rounded-xl border border-gray-200 bg-white p-3 shadow-sm sm:p-5">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-gray-900">
              Product Catalog
            </h2>

            <p className="mt-1 text-sm text-gray-500">
              Products are loaded from the active data source.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowForm(!isFormOpen);
              dismissToast();
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            {showForm ? <X size={17} /> : <Plus size={17} />}
            {isFormOpen ? "Cancel" : "Add Product"}
          </button>
        </div>

        <p className="mb-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-800">
          Products are archived, never permanently deleted. Archived
          products remain listed for existing batch references and are
          excluded from new batch selection.
        </p>

        {isFormOpen && (
          <form
            onSubmit={addProduct}
            className="mb-6 grid gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <label className="text-sm font-medium text-gray-700">
              Product name{" "}
              <span className="required-indicator" aria-hidden="true">
                *
              </span>

              <input
                required
                name="name"
                value={form.name}
                onChange={updateField}
                placeholder="e.g. TMT Reinforcement Bar"
                className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-3"
              />
            </label>

            <label className="text-sm font-medium text-gray-700">
              Steel Brand{" "}
              <span className="required-indicator" aria-hidden="true">
                *
              </span>

              <input
                required
                name="steelBrand"
                value={form.steelBrand}
                onChange={updateField}
                placeholder="e.g. Kerala Steel"
                className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-3"
              />
            </label>

            <label className="text-sm font-medium text-gray-700">
              Price per Tonne (₹){" "}
              <span className="required-indicator" aria-hidden="true">
                *
              </span>

              <input
                required
                min="0.01"
                step="0.01"
                type="number"
                name="pricePerTonne"
                value={form.pricePerTonne}
                onChange={updateField}
                placeholder="Enter price per tonne"
                className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-3"
              />
            </label>

            <div className="text-sm font-medium text-gray-700 sm:col-span-2 lg:col-span-3">
              Available Grades{" "}
              <span className="required-indicator" aria-hidden="true">
                *
              </span>

              <div className="mt-1 flex flex-col gap-2 sm:flex-row">
                <input
                  value={newProductGrade}
                  onChange={(event) =>
                    setNewProductGrade(event.target.value)
                  }
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addProductGrade();
                    }
                  }}
                  placeholder="e.g. Fe500D"
                  className="w-full rounded-lg border border-gray-300 bg-white p-3"
                />

                <button
                  type="button"
                  onClick={addProductGrade}
                  className="rounded-lg border border-gray-300 px-4 py-2 font-semibold text-gray-700 hover:bg-gray-100"
                >
                  Add Grade
                </button>
              </div>

              <div className="mt-2 flex flex-wrap gap-2">
                {form.availableGrades.map((grade) => (
                  <span
                    key={grade}
                    className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs text-blue-800"
                  >
                    {grade}

                    <button
                      type="button"
                      aria-label={`Remove ${grade}`}
                      onClick={() =>
                        setForm((current) => ({
                          ...current,
                          availableGrades:
                            current.availableGrades.filter(
                              (item) => item !== grade,
                            ),
                        }))
                      }
                      className="font-bold"
                    >
                      ×
                    </button>
                  </span>
                ))}

                {!form.availableGrades.length && (
                  <span className="text-xs text-gray-500">
                    {DEMO_MODE
                      ? "Add one or more grades before saving."
                      : "Add one grade; the catalog API stores one grade per product."}
                  </span>
                )}
              </div>
            </div>

            <label className="text-sm font-medium text-gray-700 sm:col-span-2 lg:col-span-3">
              Description{" "}
              <span className="required-indicator" aria-hidden="true">
                *
              </span>

              <textarea
                required
                name="description"
                rows="3"
                value={form.description}
                onChange={updateField}
                placeholder="Describe the product"
                className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-3"
              />
            </label>

            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 sm:col-span-2 lg:col-span-3 sm:justify-self-start"
            >
              {saving ? "Saving product..." : "Save Product"}
            </button>
          </form>
        )}

        {loadError && (
          <p
            role="alert"
            className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800"
          >
            Unable to load the saved product catalog: {loadError}
          </p>
        )}

        {batchLoadError && (
          <p
            role="alert"
            className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
          >
            Product batch counts are unavailable: {batchLoadError}
          </p>
        )}

        <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_240px]">
          <label className="text-sm font-semibold text-gray-700">
            Search products

            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search product, brand, or grade"
              className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-3 font-normal"
            />
          </label>

          <label className="text-sm font-semibold text-gray-700">
            Steel grade

            <select
              value={gradeFilter}
              onChange={(event) => setGradeFilter(event.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-3 font-normal"
            >
              <option value="">All grades</option>

              {gradeOptions.map((grade) => (
                <option key={grade} value={grade}>
                  {grade}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Responsive Product Table - No Horizontal Scroll */}
        <div className="w-full min-w-0 overflow-hidden">
          <table className="w-full table-fixed text-left text-xs lg:text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="w-[8%] p-2 break-words">Product ID</th>
                <th className="w-[10%] p-2 break-words">Product</th>
                <th className="w-[9%] p-2 break-words">Steel Brand</th>
                <th className="w-[12%] p-2 break-words">
                  Available Grades
                </th>
                <th className="w-[13%] p-2 break-words">
                  Description
                </th>
                <th className="w-[10%] p-2 break-words">
                  Price / Tonne
                </th>
                <th className="w-[5%] p-2 break-words">Batches</th>
                <th className="w-[8%] p-2 break-words">Status</th>
                <th className="w-[25%] p-2 break-words">Action</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan="9"
                    className="p-6 text-center text-gray-500"
                  >
                    Loading saved products...
                  </td>
                </tr>
              ) : loadError && products.length === 0 ? (
                <tr>
                  <td
                    colSpan="9"
                    className="p-6 text-center text-red-700"
                  >
                    The saved product list is unavailable.
                  </td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td
                    colSpan="9"
                    className="p-6 text-center text-gray-500"
                  >
                    No saved products yet. Add a product to make it
                    available for batch registration.
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td
                    colSpan="9"
                    className="p-6 text-center text-gray-500"
                  >
                    No products match the current search and grade
                    filters.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((product) => (
                  <Fragment key={product.id}>
                    <tr className="border-t align-top">
                      <td className="break-words p-2 font-mono text-[10px] lg:text-xs">
                        {product.id}
                      </td>

                      <td className="break-words p-2 font-medium text-gray-900">
                        {product.name || "Steel product"}
                      </td>

                      <td className="break-words p-2">
                        {product.steelBrand || "—"}
                      </td>

                      <td className="break-words p-2">
                        <div className="flex flex-wrap gap-1">
                          {product.availableGrades.length ? (
                            product.availableGrades.map((grade) => (
                              <span
                                key={grade.id}
                                className={`rounded-full px-2 py-1 text-[10px] lg:text-xs ${
                                  grade.active
                                    ? "bg-blue-50 text-blue-800"
                                    : "bg-gray-100 text-gray-500 line-through"
                                }`}
                              >
                                {grade.name}
                              </span>
                            ))
                          ) : (
                            <span className="text-gray-500">
                              No grades
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="break-words p-2 text-gray-600">
                        {product.description || "—"}
                      </td>

                      <td className="break-words p-2">
                        {product.pricePerTonne === ""
                          ? "—"
                          : `₹${Number(
                              product.pricePerTonne,
                            ).toLocaleString("en-IN")}`}
                      </td>

                      <td className="break-words p-2 font-semibold">
                        {batchLoadError
                          ? "—"
                          : getBatchCount(product.id)}
                      </td>

                      <td className="break-words p-2">
                        <span
                          className={`inline-block rounded-full px-2 py-1 text-[10px] font-semibold lg:text-xs ${
                            product.archived
                              ? "bg-gray-100 text-gray-600"
                              : "bg-green-100 text-green-700"
                          }`}
                        >
                          {product.archived ? "Archived" : "Active"}
                        </span>
                      </td>

                     <td className="break-words p-2">
  <div className="flex flex-wrap items-center gap-2">
    <Link
      href={`/manufacturer/batches?productId=${encodeURIComponent(product.id)}#registered-batches`}
      title="View Batches"
      aria-label="View Batches"
      className="rounded-md border border-gray-300 p-2 text-gray-700 hover:bg-gray-100"
    >
      <Eye size={15} />
    </Link>

    {!product.archived && (
      <Link
        href={`/manufacturer/batches?productId=${encodeURIComponent(product.id)}#register-batch`}
        title="Register New Batch"
        aria-label="Register New Batch"
        className="rounded-md bg-blue-600 p-2 text-white hover:bg-blue-700"
      >
        <PackagePlus size={15} />
      </Link>
    )}

    <button
      type="button"
      onClick={() => openEditor(product, "edit")}
      title="Edit Product"
      aria-label="Edit Product"
      className="rounded-md border border-gray-300 p-2 text-gray-700 hover:bg-gray-100"
    >
      <Pencil size={15} />
    </button>

    <button
      type="button"
      onClick={() => openEditor(product, "grades")}
      title="Manage Grades"
      aria-label="Manage Grades"
      className="rounded-md border border-gray-300 p-2 text-gray-700 hover:bg-gray-100"
    >
      <Tags size={15} />
    </button>

    {!product.archived && (
      <button
        type="button"
        onClick={() => archiveSavedProduct(product)}
        disabled={Boolean(archivingId)}
        title={
          archivingId === product.id ? "Archiving..." : "Archive Product"
        }
        aria-label="Archive Product"
        className="rounded-md border border-red-200 p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"
      >
        <Archive size={15} />
      </button>
    )}
  </div>

  {product.archived && (
    <p className="mt-1 text-xs text-gray-500">
      Unavailable for new batches
    </p>
  )}
</td>
                    </tr>

                    {editingProductId === product.id && (
                      <tr className="border-t bg-gray-50">
                        <td colSpan="9" className="p-4">
                          {editorMode === "edit" && editForm ? (
                            <form
                              onSubmit={saveProductChanges}
                              className="grid gap-3 sm:grid-cols-2"
                            >
                              {[
                                ["name", "Product name"],
                                ["steelBrand", "Brand name"],
                                ["pricePerTonne", "Price per Tonne (₹)"],
                              ].map(([field, label]) => (
                                <label
                                  key={field}
                                  className="text-sm font-medium text-gray-700"
                                >
                                  {label}

                                  <span
                                    className="required-indicator"
                                    aria-hidden="true"
                                  >
                                    *
                                  </span>

                                  <input
                                    required
                                    min={
                                      field === "pricePerTonne"
                                        ? "0.01"
                                        : undefined
                                    }
                                    step={
                                      field === "pricePerTonne"
                                        ? "0.01"
                                        : undefined
                                    }
                                    type={
                                      field === "pricePerTonne"
                                        ? "number"
                                        : "text"
                                    }
                                    value={editForm[field]}
                                    onChange={(event) =>
                                      setEditForm((current) => ({
                                        ...current,
                                        [field]: event.target.value,
                                      }))
                                    }
                                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-3"
                                  />
                                </label>
                              ))}

                              <label className="text-sm font-medium text-gray-700 sm:col-span-2">
                                Description

                                <textarea
                                  rows="2"
                                  value={editForm.description}
                                  onChange={(event) =>
                                    setEditForm((current) => ({
                                      ...current,
                                      description: event.target.value,
                                    }))
                                  }
                                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-3"
                                />
                              </label>

                              <div className="flex gap-2 sm:col-span-2">
                                <button
                                  type="submit"
                                  disabled={saving}
                                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                                >
                                  {saving
                                    ? "Saving..."
                                    : "Save Changes"}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setEditingProductId("")}
                                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm"
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          ) : (
                            <div>
                              <h3 className="font-semibold text-gray-900">
                                Manage grades for {product.name}
                              </h3>

                              <div className="my-3 flex flex-wrap gap-2">
                                {product.availableGrades.map((grade) => (
                                  <div
                                    key={grade.id}
                                    className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2"
                                  >
                                    <span className="text-sm">
                                      {grade.name}
                                    </span>

                                    <span className="text-xs text-gray-500">
                                      {grade.active
                                        ? "Active"
                                        : "Inactive"}
                                    </span>

                                    <button
                                      type="button"
                                      disabled={savingGrades}
                                      onClick={() =>
                                        setGradeActive(
                                          product,
                                          grade,
                                          !grade.active,
                                        )
                                      }
                                      className="text-xs font-semibold text-blue-700 disabled:opacity-50"
                                    >
                                      {grade.active
                                        ? "Deactivate"
                                        : "Activate"}
                                    </button>
                                  </div>
                                ))}

                                {!product.availableGrades.length && (
                                  <p className="text-sm text-gray-500">
                                    No grades are registered for this
                                    product.
                                  </p>
                                )}
                              </div>

                              <div className="flex flex-col gap-2 sm:flex-row">
                                <input
                                  value={newManagedGrade}
                                  onChange={(event) =>
                                    setNewManagedGrade(event.target.value)
                                  }
                                  placeholder="New grade, e.g. Fe550D"
                                  className="rounded-lg border border-gray-300 bg-white p-3"
                                />

                                <button
                                  type="button"
                                  disabled={savingGrades}
                                  onClick={() =>
                                    addManagedGrade(product)
                                  }
                                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                                >
                                  {savingGrades
                                    ? "Saving..."
                                    : "Add Grade"}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setEditingProductId("")}
                                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm"
                                >
                                  Close
                                </button>
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))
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
