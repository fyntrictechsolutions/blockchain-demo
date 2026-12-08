
import { API_BASE, apiRequest } from "./api";
import { DEMO_MODE } from "./dataMode";

import {
  archiveDemoProduct,
  createDemoProduct,
  getDemoBatches,
  getDemoProduct,
  getDemoProducts,
  registerDemoBatch,
  updateDemoProduct,
} from "./demoDataService";

// ----------------------------------------
// API PAGINATION
// ----------------------------------------

function getApiPath(url) {
  const baseUrl = new URL(`${API_BASE}/`);
  const nextUrl = new URL(url, baseUrl);

  if (
    nextUrl.origin !== baseUrl.origin ||
    !nextUrl.pathname.startsWith(baseUrl.pathname)
  ) {
    throw new Error("The API returned an invalid pagination URL.");
  }

  return `/${nextUrl.pathname.slice(baseUrl.pathname.length)}${nextUrl.search}`;
}

async function getCollection(path, collectionName, token) {
  const records = [];
  const visitedPaths = new Set();
  let nextPath = path;

  while (nextPath) {
    if (visitedPaths.has(nextPath)) {
      throw new Error(`The ${collectionName} API returned a pagination loop.`);
    }

    visitedPaths.add(nextPath);

    const data = await apiRequest(nextPath, { token });

    if (Array.isArray(data)) {
      records.push(...data);
      break;
    }

    const page = Array.isArray(data?.results)
      ? data.results
      : data?.[collectionName];

    if (!Array.isArray(page)) {
      throw new Error(
        `The ${collectionName} API returned an unsupported response.`
      );
    }

    records.push(...page);

    nextPath = data.next ? getApiPath(data.next) : "";
  }

  return records;
}

// ----------------------------------------
// NORMALIZE PRODUCT GRADES
// ----------------------------------------

function normalizeGrades(product) {
  const gradeRecords =
    product?.availableGrades ??
    product?.available_grades ??
    product?.grades ??
    (product?.steelGrade ||
    product?.steel_grade ||
    product?.product_grade ||
    product?.grade
      ? [
          product.steelGrade ||
          product.steel_grade ||
          product.product_grade ||
          product.grade,
        ]
      : []);

  if (!Array.isArray(gradeRecords)) {
    return [];
  }

  const seen = new Set();

  return gradeRecords
    .map((grade, index) => {
      const gradeName =
        typeof grade === "string"
          ? grade
          : grade?.name || grade?.grade || grade?.value || "";

      if (!gradeName) return null;

      const normalizedName = String(gradeName).trim();

      if (!normalizedName) return null;

      const duplicateKey = normalizedName.toLowerCase();

      if (seen.has(duplicateKey)) return null;

      seen.add(duplicateKey);

      return {
        ...(typeof grade === "object" ? grade : {}),

        id: String(
          typeof grade === "object"
            ? grade.id ?? grade._id ?? normalizedName
            : normalizedName || index
        ),

        name: normalizedName,

        pricePerTonne:
          typeof grade === "object"
            ? grade.pricePerTonne ??
              grade.price_per_tonne ??
              grade.grade_price_per_tonne ??
              ""
            : "",

        active:
          typeof grade === "object"
            ? Boolean(
                grade.is_active ??
                grade.isActive ??
                grade.active ??
                true
              )
            : true,
      };
    })
    .filter(Boolean);
}

// ----------------------------------------
// NORMALIZE PRODUCT
// ----------------------------------------

export function normalizeProduct(product) {
  const id =
    product?.id ??
    product?._id ??
    product?.product_id ??
    product?.productId;

  if (id === undefined || id === null || id === "") {
    throw new Error("The products API returned a product without an ID.");
  }

  const availableGrades = normalizeGrades(product);

  const legacyGrade =
    product.steelGrade ||
    product.steel_grade ||
    product.product_grade ||
    product.grade ||
    availableGrades.find((grade) => grade.active)?.name ||
    availableGrades[0]?.name ||
    "";

  return {
    ...product,

    id: String(id),

    name:
      product.name ||
      product.product_name ||
      "",

    manufacturerName:
      product.manufacturerName ||
      product.manufacturer_name ||
      product.product_company_name ||
      product.company_name ||
      product.steelBrand ||
      product.steel_brand ||
      product.brand ||
      "",

    steelGrade: legacyGrade,
    grade: legacyGrade,

    availableGrades,

    description:
      product.description ||
      product.product_description ||
      "",

    pricePerTonne:
      product.pricePerTonne ??
      product.price_per_tonne ??
      product.product_price_per_tonne ??
      product.price ??
      "",

    archived: Boolean(
      product.archived ??
      product.isArchived ??
      product.is_archived ??
      product.archived_at ??
      (product.product_is_active === false)
    ),
  };
}

// ----------------------------------------
// NORMALIZE BATCH
// ----------------------------------------

export function normalizeBatch(batch) {
  const batchCode =
    batch?.batchCode ||
    batch?.batch_code ||
    batch?.batch_id ||
    "";

  const id =
    batch?.id ??
    batch?._id ??
    batch?.batch_id;

  const relatedProduct =
    typeof batch?.product === "object"
      ? batch.product
      : null;

  const productId =
    batch?.productId ??
    batch?.product_id ??
    batch?.batch_product ??
    relatedProduct?.id ??
    relatedProduct?._id ??
    batch?.product;

  if (!batchCode) {
    throw new Error("The batches API returned a batch without a batch ID.");
  }

  const originalQuantity =
    batch?.batch_original_quantity ??
    batch?.batch_quantity ??
    batch?.quantity;

  const availableQuantity =
    batch?.batch_available_quantity ??
    batch?.available_quantity ??
    originalQuantity;

  const orderedQuantity =
    batch?.batch_ordered_quantity ??
    batch?.ordered_quantity ??
    (
      Number.isFinite(Number(originalQuantity)) &&
      Number.isFinite(Number(availableQuantity))
        ? String(Number(originalQuantity) - Number(availableQuantity))
        : "0"
    );

  return {
    ...batch,

    id:
      id === undefined || id === null
        ? String(batchCode)
        : String(id),

    batchId:
      id === undefined || id === null
        ? ""
        : String(id),

    batchCode: String(batchCode),

    productId:
      productId === undefined || productId === null
        ? ""
        : String(productId),

    quantity: originalQuantity,
    originalQuantity,
    availableQuantity,
    orderedQuantity,

    steelGrade:
      batch?.steelGrade ??
      batch?.steel_grade ??
      batch?.batch_grade ??
      batch?.grade ??
      "",

    manufacturerName:
      batch?.manufacturer_name ??
      batch?.product_company_name ??
      batch?.product_brand ??
      batch?.steel_brand ??
      "",

    manufacturing_date:
      batch?.manufacturing_date ??
      batch?.batch_manufacturing_date,

    blockchain_status:
      batch?.blockchain_status ??
      batch?.transaction_status ??
      batch?.tx_status,

    txStatus:
      batch?.blockchain_status ??
      batch?.transaction_status ??
      batch?.tx_status,
  };
}

// ----------------------------------------
// PRODUCT GRADE PAYLOAD
// ----------------------------------------

function prepareGrades(grades) {
  if (!Array.isArray(grades)) {
    throw new Error("Available grades must be an array.");
  }

  const seen = new Set();

  return grades.map((grade) => {
    const name = String(
      typeof grade === "string"
        ? grade
        : grade?.name || grade?.grade || ""
    ).trim();

    if (!name) {
      throw new Error("A steel grade cannot be empty.");
    }

    const key = name.toLowerCase();

    if (seen.has(key)) {
      throw new Error(`${name} is already in the grade list.`);
    }

    seen.add(key);

    const pricePerTonne =
      typeof grade === "object"
        ? grade.pricePerTonne ?? grade.price_per_tonne ?? grade.grade_price_per_tonne
        : undefined;

    return {
      grade: name,
      is_active:
        typeof grade === "object"
          ? Boolean(grade.active ?? grade.is_active ?? true)
          : true,
      ...(pricePerTonne === undefined || pricePerTonne === ""
        ? {}
        : { price_per_tonne: pricePerTonne }),
    };
  });
}

// ----------------------------------------
// GET PRODUCTS
// ----------------------------------------

export async function getCatalogProducts(token) {
  if (DEMO_MODE) {
    return getDemoProducts().map(normalizeProduct);
  }

  const products = await getCollection(
    "/api/products/",
    "products",
    token
  );

  return products.map(normalizeProduct);
}

export async function getRegisteredBatches(token) {
  if (DEMO_MODE) {
    return getDemoBatches().map(normalizeBatch);
  }

  const batches = await getCollection(
    "/api/batches/",
    "batches",
    token
  );

  return batches.map(normalizeBatch);
}

export async function getProducts() {
  if (DEMO_MODE) {
    return getDemoProducts({
      includeArchived: false,
      ownerScoped: false,
    })
      .map((product) =>
        getDemoProduct(product.id, { publicCatalog: true })
      )
      .map(normalizeProduct);
  }

  const products = await getCollection(
    "/api/products/",
    "products"
  );

  return products
    .map(normalizeProduct)
    .filter((product) => !product.archived);
}

export async function getProduct(id) {
  if (DEMO_MODE) {
    const product = normalizeProduct(
      getDemoProduct(id, { publicCatalog: true })
    );

    const batches = getDemoBatches({
      ownerScoped: false,
    }).filter(
      (batch) => String(batch.productId) === product.id
    );

    return {
      ...product,
      batches: batches.map(normalizeBatch),
    };
  }

  const product = normalizeProduct(
    await apiRequest(
      `/api/products/${encodeURIComponent(id)}/`
    )
  );

  const batches = await getRegisteredBatches();

  return {
    ...product,
    batches: batches.filter(
      (batch) => batch.productId === product.id
    ),
  };
}

// ----------------------------------------
// CREATE PRODUCT WITH MULTIPLE GRADES
// ----------------------------------------

export const createProduct = (payload, token) => {
  if (DEMO_MODE) {
    return Promise.resolve(createDemoProduct(payload));
  }

  const grades = prepareGrades(
    payload.available_grades ??
    payload.availableGrades ??
    (payload.product_grade ? [payload.product_grade] : [])
  );

  if (!grades.length) {
    throw new Error("Add at least one steel grade.");
  }

  const apiPayload = {
    ...payload,
    available_grades: grades,
  };

  delete apiPayload.availableGrades;

  return apiRequest("/api/products/", {
    method: "POST",
    body: apiPayload,
    token,
  });
};

// ----------------------------------------
// UPDATE PRODUCT
// ----------------------------------------

export const updateProduct = (id, payload, token) => {
  if (DEMO_MODE) {
    return Promise.resolve(updateDemoProduct(id, payload));
  }

  const apiPayload = { ...payload };

  if (
    Object.prototype.hasOwnProperty.call(
      apiPayload,
      "available_grades"
    ) ||
    Object.prototype.hasOwnProperty.call(
      apiPayload,
      "availableGrades"
    )
  ) {
    const grades = prepareGrades(
      apiPayload.available_grades ??
      apiPayload.availableGrades
    );

    apiPayload.available_grades = grades;

    delete apiPayload.availableGrades;
  }

  return apiRequest(
    `/api/products/${encodeURIComponent(id)}/`,
    {
      method: "PATCH",
      body: apiPayload,
      token,
    }
  );
};

// ----------------------------------------
// ARCHIVE PRODUCT
// ----------------------------------------

export const archiveProduct = (id, token) =>
  DEMO_MODE
    ? Promise.resolve(archiveDemoProduct(id))
    : apiRequest(
        `/api/products/${encodeURIComponent(id)}/`,
        {
          method: "PATCH",
          body: { is_archived: true },
          token,
        }
      );

// ----------------------------------------
// REGISTER BATCH
// ----------------------------------------

export const registerBatch = (formData, token) =>
  DEMO_MODE
    ? registerDemoBatch(formData)
    : apiRequest("/api/batches/", {
        method: "POST",
        body: formData,
        token,
      });

// ----------------------------------------
// TAMPER TEST CERTIFICATE
// ----------------------------------------

export const tamperTestCertificate = (
  batchCode,
  file,
  token
) => {
  if (DEMO_MODE) {
    throw new Error("Use the demo tamper function in demo mode.");
  }

  const formData = new FormData();

  formData.append("certificate", file);

  return apiRequest(
    `/api/batches/${encodeURIComponent(batchCode)}/tamper-test-certificate/`,
    {
      method: "POST",
      body: formData,
      token,
    }
  );
};
