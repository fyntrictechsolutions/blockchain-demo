import { pbkdf2Async } from "@noble/hashes/pbkdf2";
import { sha256 } from "@noble/hashes/sha2";
import { clearDemoCertificates, deleteDemoCertificate, getDemoCertificate, saveDemoCertificate } from "./demoCertificateStorage";

const STORAGE_KEY = "proofmesh-demo-data-v1";
const ACCOUNTS_STORAGE_KEY = "proofmesh-demo-accounts-v1";
const REVISION_KEY = "proofmesh-demo-revision-v1";
const CHANGE_EVENT = "proofmesh-demo-data-change";
const STORE_VERSION = 1;
const MAX_CERTIFICATE_SIZE = 10 * 1024 * 1024;
const PASSWORD_HASH_ALGORITHM = "pbkdf2-sha256";
const PASSWORD_HASH_ITERATIONS = 600_000;
const PASSWORD_HASH_LENGTH = 32;

function emptyStore() {
  return {
    version: STORE_VERSION,
    revision: 0,
    products: [],
    batches: [],
    orders: [],
    activity: [],
  };
}

function requireBrowser() {
  if (typeof window === "undefined") {
    throw new Error("Demo data is available only in the browser.");
  }
}

function requireDemoMode() {
  if (String(process.env.NEXT_PUBLIC_DEMO_MODE || "true").toLowerCase() === "false") {
    throw new Error("Local demo storage is disabled. Use the configured backend.");
  }
  requireBrowser();
}

function readDemoAccountsStorage() {
  const raw = localStorage.getItem(ACCOUNTS_STORAGE_KEY);
  if (raw === null) return [];
  let accounts;
  try {
    accounts = JSON.parse(raw);
  } catch (error) {
    throw new Error(
      `Demo accounts are unreadable: ${error.message}. Reset the local demo data to continue.`,
    );
  }
  if (!Array.isArray(accounts)) {
    throw new Error(
      "Demo accounts use an unsupported format. Reset local demo data to continue.",
    );
  }
  return accounts;
}

function writeDemoAccountsStorage(accounts) {
  localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
  const revision = Number(localStorage.getItem(REVISION_KEY) || 0) + 1;
  localStorage.setItem(REVISION_KEY, String(revision));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function readStore() {
  requireDemoMode();
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) {
    const initial = emptyStore();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
    localStorage.setItem(REVISION_KEY, "0");
    return initial;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(
      `Demo data is unreadable: ${error.message}. Reset the local demo data to continue.`,
    );
  }
  if (!parsed || parsed.version !== STORE_VERSION) {
    throw new Error(
      "Demo data uses an unsupported format. Reset local demo data to continue.",
    );
  }

  if (Object.hasOwn(parsed, "users")) {
    const accounts = readDemoAccountsStorage();
    const accountIds = new Set(accounts.map((account) => String(account.id)));
    const emails = new Set(
      accounts.map((account) => String(account.email || "").toLowerCase()),
    );
    const usernames = new Set(
      accounts.map((account) => String(account.username || "").toLowerCase()),
    );
    for (const account of Array.isArray(parsed.users) ? parsed.users : []) {
      if (
        accountIds.has(String(account.id)) ||
        emails.has(String(account.email || "").toLowerCase()) ||
        usernames.has(String(account.username || "").toLowerCase())
      ) {
        continue;
      }
      accounts.push(account);
      accountIds.add(String(account.id));
      emails.add(String(account.email || "").toLowerCase());
      usernames.add(String(account.username || "").toLowerCase());
    }
    writeDemoAccountsStorage(accounts);
    const { users: legacyUsers, ...storeWithoutUsers } = parsed;
    void legacyUsers;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(storeWithoutUsers));
    parsed = storeWithoutUsers;
  }

  const initial = emptyStore();
  return {
    ...initial,
    ...parsed,
    products: Array.isArray(parsed.products) ? parsed.products : [],
    batches: Array.isArray(parsed.batches) ? parsed.batches : [],
    orders: Array.isArray(parsed.orders) ? parsed.orders : [],
    activity: Array.isArray(parsed.activity) ? parsed.activity : [],
  };
}

function writeStore(store) {
  store.revision += 1;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  localStorage.setItem(REVISION_KEY, String(store.revision));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function updateStore(mutator) {
  const store = readStore();
  const result = mutator(store);
  writeStore(store);
  return result == null ? result : JSON.parse(JSON.stringify(result));
}

function makeId(prefix) {
  const suffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${suffix}`;
}

function secureRandomHex(byteLength) {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) {
    throw new Error(
      "Secure random generation is unavailable in this browser. Use a current browser.",
    );
  }
  const bytes = new Uint8Array(byteLength);
  cryptoApi.getRandomValues(bytes);
  return bytesToHex(bytes);
}

function makeSecureId(prefix) {
  return `${prefix}-${secureRandomHex(16)}`;
}

function now() {
  return new Date().toISOString();
}

function normalizeRole(role) {
  const normalized = String(role || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  return normalized === "administrator" || normalized === "admin"
    ? "manufacturer"
    : normalized;
}

function getProfile() {
  requireBrowser();
  const raw = localStorage.getItem("proofmesh-user");
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`The saved demo profile is unreadable: ${error.message}`);
  }
}

function getIdentity() {
  const user = getProfile();
  const id = user.id ?? user.user_id ?? user.email ?? user.username;
  return {
    id: id == null ? "" : String(id),
    role: normalizeRole(user.role || user.user_type || user.account_type),
    name:
      [user.first_name, user.last_name].filter(Boolean).join(" ") ||
      user.name ||
      user.full_name ||
      user.username ||
      "",
    company: user.company_name || user.company?.name || "",
  };
}

function assertCanManageProduct(product) {
  const identity = getIdentity();
  if (
    identity.role !== "manufacturer" ||
    !identity.id ||
    product.ownerId !== identity.id
  ) {
    throw new Error("You do not have permission to manage this demo product.");
  }
}

function gradeName(grade) {
  return String(
    typeof grade === "string"
      ? grade
      : grade?.name || grade?.grade || grade?.value || "",
  ).trim();
}

function normalizeGrade(grade, existing = []) {
  const name = gradeName(grade);
  if (!name) throw new Error("Steel grade names cannot be empty.");
  const previous = existing.find(
    (item) =>
      item.id === String(grade?.id ?? grade?._id ?? "") ||
      item.name.toLowerCase() === name.toLowerCase(),
  );
  const isActive =
    typeof grade === "string"
      ? true
      : Boolean(grade.is_active ?? grade.isActive ?? grade.active ?? true);
  const pricePerTonne =
    typeof grade === "object"
      ? grade.pricePerTonne ??
        grade.price_per_tonne ??
        grade.grade_price_per_tonne
      : undefined;
  return {
    id: String(grade?.id ?? grade?._id ?? previous?.id ?? makeId("grade")),
    name,
    active: isActive,
    ...(pricePerTonne === undefined || pricePerTonne === ""
      ? {}
      : { pricePerTonne: Number(pricePerTonne) }),
  };
}

function validateUniqueGrades(grades) {
  const names = new Set();
  for (const grade of grades) {
    const key = grade.name.toLowerCase();
    if (names.has(key)) {
      throw new Error(`The grade "${grade.name}" is duplicated on this product.`);
    }
    names.add(key);
  }
}

function addActivity(store, action, details = {}) {
  store.activity.unshift({
    id: makeId("activity"),
    action,
    createdAt: now(),
    demoOnly: true,
    transactionHash: "",
    blockNumber: null,
    status: "Demo only — no blockchain transaction submitted",
    ...details,
  });
}

function findProduct(store, id) {
  return store.products.find((product) => product.id === String(id));
}

function findBatch(store, id) {
  return store.batches.find(
    (batch) => batch.id === String(id) || batch.batchCode === String(id),
  );
}

function filterProductsForOwner(products, ownerScoped) {
  if (!ownerScoped) return products;
  const identity = getIdentity();
  if (identity.role === "manufacturer" && identity.id) {
    return products.filter((product) => product.ownerId === identity.id);
  }
  return [];
}

function productView(store, product) {
  const batches = store.batches
    .filter((batch) => batch.productId === product.id && !batch.archived)
    .map((batch) => ({
      id: batch.id,
      batchCode: batch.batchCode,
      grade: batch.steelGrade,
      quantity: batch.quantity,
      txStatus: "demo-not-on-chain",
      demoOnly: true,
    }));
  return { ...product, batches };
}

function digestHex(buffer) {
  return bytesToHex(new Uint8Array(buffer));
}

function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function hashCertificate(file) {
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new Error("A quality certificate PDF is required.");
  }
  if (
    !file.name?.toLowerCase().endsWith(".pdf") ||
    (file.type && file.type !== "application/pdf") ||
    file.size <= 0 ||
    file.size > MAX_CERTIFICATE_SIZE
  ) {
    throw new Error("Choose a non-empty PDF certificate no larger than 10 MB.");
  }
  if (!globalThis.crypto?.subtle) {
    throw new Error("Secure local PDF hashing is unavailable in this browser.");
  }
  const buffer = await file.arrayBuffer();
  if (new TextDecoder().decode(buffer.slice(0, 5)) !== "%PDF-") {
    throw new Error("The selected file does not have a valid PDF signature.");
  }
  return `0x${digestHex(await globalThis.crypto.subtle.digest("SHA-256", buffer))}`;
}

function getFormEntry(form, name) {
  if (typeof FormData !== "undefined" && form instanceof FormData) {
    return form.get(name);
  }
  return form?.[name];
}

export function getDemoRevision() {
  if (typeof window === "undefined") return 0;
  return Number(localStorage.getItem(REVISION_KEY) || 0);
}

export function subscribeDemoData(callback) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function getDemoProducts({ includeArchived = true, ownerScoped = true } = {}) {
  const store = readStore();
  let products = filterProductsForOwner(store.products, ownerScoped);
  if (!includeArchived) products = products.filter((product) => !product.archived);
  return products.map((product) => ({ ...product }));
}

export function getDemoProduct(id, { publicCatalog = false } = {}) {
  const store = readStore();
  const product = findProduct(store, id);
  if (!product || (publicCatalog && product.archived)) {
    throw new Error("The demo product was not found.");
  }
  if (!publicCatalog) assertCanManageProduct(product);
  return productView(store, product);
}

export function createDemoProduct(payload) {
  const name = String(payload.name || payload.product_name || "").trim();
  const rawGrades =
    payload.availableGrades ||
    payload.available_grades ||
    payload.grades ||
    (payload.grade ? [payload.grade] : []);
  if (!name) throw new Error("Product name is required.");
  if (!Array.isArray(rawGrades) || rawGrades.length === 0) {
    throw new Error("Add at least one steel grade to the product.");
  }

  const grades = rawGrades.map((grade) => normalizeGrade(grade));
  validateUniqueGrades(grades);
  const identity = getIdentity();
  const product = {
    id: makeId("product"),
    name,
    manufacturerName: identity.company,
    availableGrades: grades,
    description: String(payload.description || "").trim(),
    pricePerTonne: Number(
      payload.pricePerTonne ?? payload.price_per_tonne ?? payload.price ?? 0,
    ),
    archived: false,
    ownerId: identity.id,
    createdAt: now(),
    demoOnly: true,
  };
  if (!Number.isFinite(product.pricePerTonne) || product.pricePerTonne < 0) {
    throw new Error("Product price must be a non-negative number.");
  }
  if (identity.role !== "manufacturer" || !identity.id) {
    throw new Error("Only signed-in Manufacturer accounts can create products.");
  }

  return updateStore((store) => {
    store.products.push(product);
    addActivity(store, "Product created (demo)", { productId: product.id });
    return product;
  });
}

export function updateDemoProduct(id, payload) {
  return updateStore((store) => {
    const product = findProduct(store, id);
    if (!product) throw new Error("The demo product was not found.");
    assertCanManageProduct(product);

    if (Object.hasOwn(payload, "name")) {
      const name = String(payload.name || "").trim();
      if (!name) throw new Error("Product name is required.");
      product.name = name;
    }
    if (
      Object.hasOwn(payload, "steelBrand") ||
      Object.hasOwn(payload, "steel_brand") ||
      Object.hasOwn(payload, "brand")
    ) {
      const brand = String(
        payload.steelBrand || payload.steel_brand || payload.brand || "",
      ).trim();
      if (!brand) throw new Error("Brand name is required.");
      product.steelBrand = brand;
    }
    if (Object.hasOwn(payload, "description")) {
      product.description = String(payload.description || "").trim();
    }
    if (
      Object.hasOwn(payload, "pricePerTonne") ||
      Object.hasOwn(payload, "price_per_tonne") ||
      Object.hasOwn(payload, "price")
    ) {
      const price = Number(
        payload.pricePerTonne ?? payload.price_per_tonne ?? payload.price,
      );
      if (!Number.isFinite(price) || price < 0) {
        throw new Error("Product price must be a non-negative number.");
      }
      product.pricePerTonne = price;
    }

    const gradesField = [
      "availableGrades",
      "available_grades",
      "grades",
    ].find((field) => Object.hasOwn(payload, field));
    if (gradesField) {
      const values = payload[gradesField];
      if (!Array.isArray(values)) {
        throw new Error("Product grades must be provided as a list.");
      }
      const updatedGrades = values.map((grade) =>
        normalizeGrade(grade, product.availableGrades),
      );
      validateUniqueGrades(updatedGrades);
      const submittedIds = new Set(updatedGrades.map((grade) => grade.id));
      for (const previous of product.availableGrades) {
        if (!submittedIds.has(previous.id)) {
          updatedGrades.push({ ...previous, active: false });
        }
      }
      product.availableGrades = updatedGrades;
    }

    if (Object.hasOwn(payload, "archived") || Object.hasOwn(payload, "is_archived")) {
      product.archived = Boolean(payload.archived ?? payload.is_archived);
    }
    product.updatedAt = now();
    addActivity(store, "Product updated (demo)", { productId: product.id });
    return product;
  });
}

export function addDemoGrade(productId, gradeNameInput) {
  const name = String(gradeNameInput || "").trim();
  if (!name) throw new Error("Steel grade name is required.");
  return updateStore((store) => {
    const product = findProduct(store, productId);
    if (!product) throw new Error("The demo product was not found.");
    assertCanManageProduct(product);
    if (
      product.availableGrades.some(
        (grade) => grade.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      throw new Error("That grade already exists on this product.");
    }
    const grade = { id: makeId("grade"), name, active: true };
    product.availableGrades.push(grade);
    product.updatedAt = now();
    addActivity(store, "Product grade added (demo)", {
      productId: product.id,
      grade: name,
    });
    return grade;
  });
}

export function updateDemoGrade(productId, gradeId, changes) {
  return updateStore((store) => {
    const product = findProduct(store, productId);
    if (!product) throw new Error("The demo product was not found.");
    assertCanManageProduct(product);
    const grade = product.availableGrades.find(
      (item) => item.id === String(gradeId),
    );
    if (!grade) throw new Error("The demo grade was not found.");
    const name = String(changes.name ?? grade.name).trim();
    if (!name) throw new Error("Steel grade name is required.");
    if (
      product.availableGrades.some(
        (item) =>
          item.id !== grade.id &&
          item.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      throw new Error("That grade already exists on this product.");
    }
    grade.name = name;
    if (Object.hasOwn(changes, "active")) grade.active = Boolean(changes.active);
    product.updatedAt = now();
    addActivity(store, "Product grade updated (demo)", {
      productId: product.id,
      grade: name,
    });
    return grade;
  });
}

export function deleteDemoGrade(productId, gradeId) {
  return updateDemoGrade(productId, gradeId, { active: false });
}

export function archiveDemoProduct(id) {
  return updateDemoProduct(id, { archived: true });
}

export function deleteDemoProduct(id) {
  const store = readStore();
  const product = findProduct(store, id);
  if (!product) throw new Error("The demo product was not found.");
  assertCanManageProduct(product);
  const hasBatches = store.batches.some((batch) => batch.productId === product.id);
  if (hasBatches) return archiveDemoProduct(id);
  return updateStore((current) => {
    current.products = current.products.filter((item) => item.id !== product.id);
    addActivity(current, "Product removed (demo)", { productId: product.id });
    return product;
  });
}

export function getDemoBatches({ ownerScoped = true, includeArchived = true } = {}) {
  const store = readStore();
  let batches = store.batches;
  if (ownerScoped) {
    const identity = getIdentity();
    if (identity.role === "manufacturer" && identity.id) {
      const productIds = new Set(
        store.products
          .filter((product) => product.ownerId === identity.id)
          .map((product) => product.id),
      );
      batches = batches.filter((batch) => productIds.has(batch.productId));
    } else {
      batches = [];
    }
  }
  if (!includeArchived) batches = batches.filter((batch) => !batch.archived);
  return batches.map((batch) => {
    const product = findProduct(store, batch.productId);
    return {
      ...batch,
      product: product
        ? {
            id: product.id,
            name: product.name,
            manufacturerName: product.manufacturerName || product.steelBrand || "",
          }
        : null,
      product_name: product?.name || "",
      manufacturer_name: product?.manufacturerName || product?.steelBrand || "",
      product_grade: batch.steelGrade,
      certificate_hash: batch.certificate?.sha256 || "",
      tx_hash: "",
      transaction_hash: "",
      blockchain_status: "Demo only — not registered on blockchain",
      tx_status: "Not submitted",
    };
  });
}

export async function registerDemoBatch(form) {
  const productId = String(getFormEntry(form, "product") || "").trim();
  const batchCode = String(
    getFormEntry(form, "batch_code") || getFormEntry(form, "batchCode") || "",
  ).trim();
  const selectedGrade = String(
    getFormEntry(form, "grade") || getFormEntry(form, "steelGrade") || "",
  ).trim();
  const manufacturingDate = String(
    getFormEntry(form, "manufacturing_date") ||
      getFormEntry(form, "manufacturingDate") ||
      "",
  ).trim();
  const quantity = Number(getFormEntry(form, "quantity"));
  const file = getFormEntry(form, "certificate");

  if (!productId) throw new Error("Select a product before registering a batch.");
  if (!batchCode) throw new Error("Batch ID is required.");
  if (!manufacturingDate) throw new Error("Manufacturing date is required.");
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error("Quantity must be greater than zero.");
  }

  const store = readStore();
  const product = findProduct(store, productId);
  if (!product || product.archived) {
    throw new Error("Select an active demo product.");
  }
  assertCanManageProduct(product);
  const grade = product.availableGrades.find(
    (item) =>
      item.active &&
      (item.id === selectedGrade ||
        item.name.toLowerCase() === selectedGrade.toLowerCase()),
  );
  if (!grade) {
    throw new Error("Select an active grade that belongs to this product.");
  }
  if (
    store.batches.some(
      (batch) => batch.batchCode.toLowerCase() === batchCode.toLowerCase(),
    )
  ) {
    throw new Error("That Batch ID is already registered.");
  }

  const certificateHash = await hashCertificate(file);
  const id = makeId("batch");
  await saveDemoCertificate(id, file);

  const identity = getIdentity();
  const batch = {
    id,
    batchCode,
    productId: product.id,
    steelGrade: grade.name,
    manufacturingDate,
    quantity,
    certificateStorageId: id,
    certificate: {
      name: file.name,
      size: file.size,
      type: file.type || "application/pdf",
      sha256: certificateHash,
      storedLocally: true,
    },
    is_test_batch: String(getFormEntry(form, "is_test_batch") || "") === "true",
    archived: false,
    createdAt: now(),
    ownerId: identity.id,
    demoOnly: true,
    tx_hash: "",
    transaction_hash: "",
    blockchain_status: "Demo only — not registered on blockchain",
    tx_status: "Not submitted",
  };

  try {
    return updateStore((current) => {
      if (
        current.batches.some(
          (existing) =>
            existing.batchCode.toLowerCase() === batchCode.toLowerCase(),
        )
      ) {
        throw new Error("That Batch ID is already registered.");
      }
      current.batches.push(batch);
      addActivity(current, "Batch registered (demo)", {
        batchId: batchCode,
        productId: product.id,
        grade: grade.name,
      });
      return {
        ...batch,
        product: {
          id: product.id,
          name: product.name,
          manufacturerName: product.manufacturerName || product.steelBrand || "",
        },
      };
    });
  } catch (error) {
    await deleteDemoCertificate(id);
    throw error;
  }
}

export function updateDemoBatch(id, changes) {
  return updateStore((store) => {
    const batch = findBatch(store, id);
    if (!batch) throw new Error("The demo batch was not found.");
    const product = findProduct(store, batch.productId);
    if (product) assertCanManageProduct(product);
    if (
      (changes.productId && String(changes.productId) !== batch.productId) ||
      (changes.steelGrade && String(changes.steelGrade) !== batch.steelGrade)
    ) {
      throw new Error(
        "A registered batch's product and selected grade are immutable in demo history.",
      );
    }
    if (Object.hasOwn(changes, "manufacturingDate")) {
      batch.manufacturingDate = String(changes.manufacturingDate);
    }
    if (Object.hasOwn(changes, "quantity")) {
      const quantity = Number(changes.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) {
        throw new Error("Quantity must be greater than zero.");
      }
      batch.quantity = quantity;
    }
    batch.updatedAt = now();
    return batch;
  });
}

export function deleteDemoBatch(id) {
  return updateStore((store) => {
    const batch = findBatch(store, id);
    if (!batch) throw new Error("The demo batch was not found.");
    const product = findProduct(store, batch.productId);
    if (product) assertCanManageProduct(product);
    batch.archived = true;
    batch.updatedAt = now();
    addActivity(store, "Batch archived (demo)", { batchId: batch.batchCode });
    return batch;
  });
}

export function getDemoPassport(batchCode) {
  const store = readStore();
  const batch = store.batches.find(
    (item) => item.batchCode.toLowerCase() === String(batchCode).toLowerCase(),
  );
  if (!batch) throw new Error("The demo passport was not found.");
  const product = findProduct(store, batch.productId);
  return {
    batch: {
      ...batch,
      product: product
        ? {
            id: product.id,
            name: product.name,
            manufacturerName: product.manufacturerName || product.steelBrand || "",
          }
        : null,
      product_name: product?.name || "",
      manufacturer_name: product?.manufacturerName || product?.steelBrand || "",
      grade: batch.steelGrade,
      certificate_name: batch.certificate?.name || "",
      certificate_hash: batch.certificate?.sha256 || "",
      registered_at: batch.createdAt,
      current_holder: "Not established — demo mode",
      blockchain_status: "Demo only — not registered on blockchain",
      transaction_hash: "",
      tx_hash: "",
    },
    custody_timeline: [],
    verification_status: "Demo only — not verified",
    demoOnly: true,
  };
}

export async function getDemoPassportCertificate(batchCode) {
  const passport = getDemoPassport(batchCode);
  return getDemoCertificate(passport.batch.certificateStorageId);
}

export async function tamperDemoTestCertificate(batchCode) {
  const store = readStore();
  const batch = store.batches.find(
    (item) => item.batchCode.toLowerCase() === String(batchCode).toLowerCase(),
  );
  if (!batch || !batch.is_test_batch) {
    throw new Error("Only a batch explicitly designated as a demo test batch can be modified.");
  }
  const product = findProduct(store, batch.productId);
  if (product) assertCanManageProduct(product);
  const original = await getDemoCertificate(batch.certificateStorageId);
  if (!original) throw new Error("The demo certificate file is missing from IndexedDB.");
  const changed = new Blob(
    [original, "\n% Modified locally for a ProofMesh demo test.\n"],
    { type: "application/pdf" },
  );
  const certificateHash = `0x${digestHex(
    await globalThis.crypto.subtle.digest("SHA-256", await changed.arrayBuffer()),
  )}`;
  await saveDemoCertificate(batch.certificateStorageId, changed);

  return updateStore((current) => {
    const stored = findBatch(current, batch.id);
    stored.certificate = {
      ...stored.certificate,
      size: changed.size,
      sha256: certificateHash,
      modifiedLocallyForDemo: true,
    };
    stored.updatedAt = now();
    addActivity(current, "Test certificate modified locally (demo)", {
      batchId: stored.batchCode,
      status: "Local PDF changed; blockchain verification is not performed",
    });
    return stored;
  });
}

function getPublicUser(user) {
  const publicUser = { ...user };
  publicUser.role = normalizeRole(user.role);
  delete publicUser.passwordHash;
  delete publicUser.passwordSalt;
  delete publicUser.passwordHashAlgorithm;
  delete publicUser.passwordIterations;
  delete publicUser.passwordReset;
  return publicUser;
}

export function getDemoUsers() {
  const identity = getIdentity();
  if (identity.role !== "manufacturer") return [];
  readStore();
  return readDemoAccountsStorage().map(getPublicUser);
}

async function passwordDigest(password, salt) {
  const digest = await pbkdf2Async(sha256, password, salt, {
    c: PASSWORD_HASH_ITERATIONS,
    dkLen: PASSWORD_HASH_LENGTH,
  });
  return bytesToHex(digest);
}

function legacyPasswordDigest(password, salt) {
  return bytesToHex(sha256(new TextEncoder().encode(`${salt}:${password}`)));
}

function hashesMatch(first, second) {
  const left = String(first || "");
  const right = String(second || "");
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

async function verifyDemoPassword(user, password) {
  if (user.passwordHashAlgorithm === PASSWORD_HASH_ALGORITHM) {
    const iterations = Number(user.passwordIterations);
    if (
      typeof user.passwordSalt !== "string" ||
      !Number.isSafeInteger(iterations) ||
      iterations < 100_000 ||
      iterations > 1_000_000
    ) {
      return false;
    }
    return hashesMatch(
      await pbkdf2Async(sha256, password, user.passwordSalt, {
        c: iterations,
        dkLen: PASSWORD_HASH_LENGTH,
      }).then(bytesToHex),
      user.passwordHash,
    );
  }

  if (
    user.passwordHashAlgorithm ||
    typeof user.passwordSalt !== "string" ||
    !/^[a-f0-9]{64}$/i.test(String(user.passwordHash || ""))
  ) {
    return false;
  }
  return hashesMatch(
    legacyPasswordDigest(password, user.passwordSalt),
    user.passwordHash,
  );
}

function saveDemoAccount(updatedUser) {
  const accounts = readDemoAccountsStorage();
  const index = accounts.findIndex((account) => account.id === updatedUser.id);
  if (index < 0) throw new Error("The demo account could not be found.");
  accounts[index] = updatedUser;
  writeDemoAccountsStorage(accounts);
}

async function createDemoAccount(details, role) {
  requireDemoMode();
  readStore();
  const username = String(details.username || "").trim();
  const email = String(details.email || "").trim().toLowerCase();
  const password = String(details.password || "");
  if (!username || !email || !password) {
    throw new Error("Name, email, and password are required.");
  }
  if (username.length < 3) {
    throw new Error("Username must contain at least 3 characters.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Enter a valid email address.");
  }
  if (password.length < 8) {
    throw new Error("Password must contain at least 8 characters.");
  }
  if (!["buyer", "manufacturer"].includes(role)) {
    throw new Error("Choose either the Manufacturer or Buyer role.");
  }
  const companyName = String(details.company_name || "").trim();
  const accounts = readDemoAccountsStorage();
  if (
    accounts.some(
      (user) =>
        user.email.toLowerCase() === email ||
        user.username.toLowerCase() === username.toLowerCase(),
    )
  ) {
    throw new Error("A demo account with that name or email already exists.");
  }

  const id = makeId("user");
  const passwordSalt = secureRandomHex(16);
  const passwordHash = await passwordDigest(password, passwordSalt);
  const user = {
    id,
    username,
    name: username,
    email,
    role,
    company_name: role === "manufacturer" ? companyName : "",
    account_status: "active",
    passwordSalt,
    passwordHash,
    passwordHashAlgorithm: PASSWORD_HASH_ALGORITHM,
    passwordIterations: PASSWORD_HASH_ITERATIONS,
    createdAt: now(),
    demoOnly: true,
  };
  accounts.push(user);
  writeDemoAccountsStorage(accounts);
  return getPublicUser(user);
}

export async function registerDemoUser(details) {
  const requestedRole = normalizeRole(details.role);
  if (!["buyer", "manufacturer"].includes(requestedRole)) {
    throw new Error("Choose either the Manufacturer or Buyer role.");
  }
  return createDemoAccount(details, requestedRole);
}

export async function authenticateDemoUser(credentials) {
  const username = String(
    credentials.username || credentials.email || "",
  ).trim().toLowerCase();
  const password = String(credentials.password || "");
  if (!username || !password) throw new Error("Enter your demo account and password.");
  readStore();
  const accounts = readDemoAccountsStorage();
  let user = accounts.find(
    (item) =>
      item.username.toLowerCase() === username ||
      item.email.toLowerCase() === username,
  );
  if (!user || !(await verifyDemoPassword(user, password))) {
    throw new Error("Demo sign-in failed. Register this browser account first.");
  }
  if (user.account_status !== "active") {
    throw new Error("This account is inactive.");
  }
  if (user.passwordHashAlgorithm !== PASSWORD_HASH_ALGORITHM) {
    const passwordSalt = secureRandomHex(16);
    user = {
      ...user,
      passwordSalt,
      passwordHash: await passwordDigest(password, passwordSalt),
      passwordHashAlgorithm: PASSWORD_HASH_ALGORITHM,
      passwordIterations: PASSWORD_HASH_ITERATIONS,
    };
    saveDemoAccount(user);
  }
  return {
    access: makeSecureId("demo-access"),
    refresh: makeSecureId("demo-refresh"),
    user: getPublicUser(user),
    demoOnly: true,
  };
}

export async function requestDemoPasswordReset(emailInput) {
  const email = String(emailInput || "").trim().toLowerCase();
  if (!email) throw new Error("Enter the email address for your account.");

  readStore();
  const accounts = readDemoAccountsStorage();
  const user = accounts.find((item) => item.email.toLowerCase() === email);
  if (!user) {
    return { message: "If the account exists, password reset instructions are available." };
  }

  const resetToken = makeSecureId("reset");
  const resetSalt = secureRandomHex(16);
  const resetTokenHash = await passwordDigest(resetToken, resetSalt);
  const expiresAt = Date.now() + 15 * 60 * 1000;
  saveDemoAccount({
    ...user,
    passwordReset: { resetSalt, resetTokenHash, expiresAt },
  });
  return {
    message: "If the account exists, password reset instructions are available.",
    resetToken,
  };
}

export async function resetDemoPassword(details) {
  const email = String(details.email || "").trim().toLowerCase();
  const token = String(details.token || details.resetToken || "").trim();
  const password = String(details.password || "");
  if (!email || !token || !password) {
    throw new Error("Email, reset code, and new password are required.");
  }
  if (password.length < 8) {
    throw new Error("Password must contain at least 8 characters.");
  }

  readStore();
  const accounts = readDemoAccountsStorage();
  const user = accounts.find((item) => item.email.toLowerCase() === email);
  const reset = user?.passwordReset;
  if (
    !user ||
    !reset ||
    reset.expiresAt < Date.now() ||
    (await passwordDigest(token, reset.resetSalt)) !== reset.resetTokenHash
  ) {
    throw new Error("The reset code is invalid or has expired.");
  }

  const passwordSalt = secureRandomHex(16);
  const passwordHash = await passwordDigest(password, passwordSalt);
  saveDemoAccount({
    ...user,
    passwordSalt,
    passwordHash,
    passwordHashAlgorithm: PASSWORD_HASH_ALGORITHM,
    passwordIterations: PASSWORD_HASH_ITERATIONS,
    passwordReset: undefined,
  });
  updateStore((current) => {
    addActivity(current, "Account password reset (local)", {
      userId: user.id,
    });
  });
  return { message: "Password updated. Sign in with your new password." };
}

export async function changeDemoPassword(details) {
  const currentPassword = String(details.currentPassword || "");
  const newPassword = String(details.newPassword || details.password || "");
  if (!currentPassword || !newPassword) {
    throw new Error("Current and new passwords are required.");
  }
  if (newPassword.length < 8) {
    throw new Error("New password must contain at least 8 characters.");
  }

  const identity = getIdentity();
  if (!identity.id || !["manufacturer", "buyer"].includes(identity.role)) {
    throw new Error("Sign in with a Manufacturer or Buyer account to change your password.");
  }
  readStore();
  const accounts = readDemoAccountsStorage();
  const user = accounts.find(
    (item) => String(item.id) === identity.id || item.email === identity.id,
  );
  if (
    !user ||
    !(await verifyDemoPassword(user, currentPassword))
  ) {
    throw new Error("Current password is incorrect.");
  }

  const passwordSalt = secureRandomHex(16);
  const passwordHash = await passwordDigest(newPassword, passwordSalt);
  saveDemoAccount({
    ...user,
    passwordSalt,
    passwordHash,
    passwordHashAlgorithm: PASSWORD_HASH_ALGORITHM,
    passwordIterations: PASSWORD_HASH_ITERATIONS,
    passwordReset: undefined,
  });
  updateStore((current) => {
    addActivity(current, "Account password changed (local)", {
      userId: user.id,
    });
  });
  return { message: "Password changed successfully." };
}

export function createDemoOrder(items, deliveryAddress = {}) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("Add at least one product before placing an order.");
  }
  const identity = getIdentity();
  if (!identity.id) throw new Error("Sign in to place a demo order.");
  if (identity.role !== "buyer") {
    throw new Error("Only buyer accounts can place demo orders.");
  }

  return updateStore((store) => {
    const lineItems = items.map((item) => {
      const productId = String(item.product ?? item.productId ?? item.id ?? "");
      const product = findProduct(store, productId);
      if (!product || product.archived) {
        throw new Error("One or more selected products are no longer available.");
      }
      const quantity = Number(item.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) {
        throw new Error("Order quantities must be greater than zero.");
      }
      const grade = String(item.grade || item.steelGrade || "").trim();
      if (!grade) {
        throw new Error(`Select a steel grade for ${product.name}.`);
      }
      if (
        !product.availableGrades.some(
          (productGrade) =>
            productGrade.active &&
            productGrade.name.toLowerCase() === grade.toLowerCase(),
        )
      ) {
        throw new Error(
          `The selected grade is not active for ${product.name}.`,
        );
      }
      return {
        productId: product.id,
        productName: product.name,
        steelBrand: product.steelBrand,
        steelGrade: grade,
        quantity,
        pricePerTonne: product.pricePerTonne,
        subtotal: product.pricePerTonne * quantity,
      };
    });
    const order = {
      id: makeId("order"),
      orderId: `DEMO-${Date.now().toString(36).toUpperCase()}`,
      buyerId: identity.id,
      buyer_name: identity.name || identity.company || identity.id,
      buyer: { id: identity.id, name: identity.name, company: identity.company },
      items: lineItems,
      deliveryAddress: { ...deliveryAddress },
      total: lineItems.reduce((sum, item) => sum + item.subtotal, 0),
      status: "placed",
      blockchain_status: "Demo only — no transaction submitted",
      transaction_hash: "",
      created_at: now(),
      demoOnly: true,
    };
    store.orders.unshift(order);
    addActivity(store, "Order placed (demo)", { orderId: order.orderId });
    return order;
  });
}

export function getDemoOrders() {
  const store = readStore();
  const identity = getIdentity();
  if (identity.role === "manufacturer") {
    const productIds = new Set(
      store.products
        .filter((product) => product.ownerId === identity.id)
        .map((product) => product.id),
    );
    return store.orders
      .filter((order) => order.items.some((item) => productIds.has(item.productId)))
      .map((order) => ({ ...order }));
  }
  return store.orders
    .filter((order) => order.buyerId === identity.id)
    .map((order) => ({ ...order }));
}

export function updateDemoOrder(id, changes) {
  return updateStore((store) => {
    const order = store.orders.find((item) => item.id === String(id));
    if (!order) throw new Error("The demo order was not found.");
    const identity = getIdentity();
    const productIds = new Set(
      store.products
        .filter((product) => product.ownerId === identity.id)
        .map((product) => product.id),
    );
    const isManufacturerOrder =
      identity.role === "manufacturer" &&
      order.items.some((item) => productIds.has(item.productId));
    if (!isManufacturerOrder && !(identity.role === "buyer" && order.buyerId === identity.id)) {
      throw new Error("You do not have permission to update this demo order.");
    }
    if (Object.hasOwn(changes, "status")) {
      if (changes.status === "delivered") {
        order.status = "delivered_demo";
        order.blockchain_status = "Demo only — no custody transaction submitted";
      } else {
        order.status = String(changes.status);
      }
    }
    order.updated_at = now();
    addActivity(store, "Order updated (demo)", { orderId: order.orderId });
    return order;
  });
}

export function deliverDemoOrder(id) {
  const identity = getIdentity();
  if (identity.role !== "manufacturer" || !identity.id) {
    throw new Error("Only a Manufacturer account can mark an order delivered.");
  }
  return updateStore((store) => {
    const order = store.orders.find((item) => item.id === String(id));
    if (!order) throw new Error("The demo order was not found.");
    const productIds = new Set(
      store.products
        .filter((product) => product.ownerId === identity.id)
        .map((product) => product.id),
    );
    if (!order.items.some((item) => productIds.has(item.productId))) {
      throw new Error("This order does not belong to your product catalog.");
    }
    if (!["placed", "paid", "ready_for_delivery"].includes(order.status)) {
      throw new Error("This demo order is not eligible for delivery.");
    }
    order.status = "delivered_demo";
    order.blockchain_status = "Demo only — no custody transaction submitted";
    order.updated_at = now();
    addActivity(store, "Order delivery marked (demo)", {
      orderId: order.orderId,
    });
    return order;
  });
}

export function deleteDemoOrder(id) {
  return updateStore((store) => {
    const order = store.orders.find((item) => item.id === String(id));
    if (!order) throw new Error("The demo order was not found.");
    const identity = getIdentity();
    const productIds = new Set(
      store.products
        .filter((product) => product.ownerId === identity.id)
        .map((product) => product.id),
    );
    const isManufacturerOrder =
      identity.role === "manufacturer" &&
      order.items.some((item) => productIds.has(item.productId));
    if (!isManufacturerOrder && !(identity.role === "buyer" && order.buyerId === identity.id)) {
      throw new Error("You do not have permission to remove this demo order.");
    }
    store.orders = store.orders.filter((item) => item.id !== String(id));
    addActivity(store, "Demo order removed", { orderId: order.orderId });
    return order;
  });
}

export function getDemoActivity() {
  const identity = getIdentity();
  if (identity.role !== "manufacturer") return [];
  return readStore().activity.map((item) => ({ ...item }));
}

export function getDemoDashboardStats() {
  const identity = getIdentity();
  if (identity.role !== "manufacturer" || !identity.id) {
    throw new Error("Manufacturer access is required to load dashboard statistics.");
  }
  const store = readStore();
  const ownedProducts = store.products.filter(
    (product) => product.ownerId === identity.id,
  );
  const productIds = new Set(ownedProducts.map((product) => product.id));
  const orders = store.orders.filter((order) =>
    order.items.some((item) => productIds.has(item.productId)),
  );
  return {
    totalProducts: ownedProducts.filter((product) => !product.archived).length,
    registeredBatches: store.batches.filter(
      (batch) => productIds.has(batch.productId) && !batch.archived,
    ).length,
    orders: orders.length,
    blockchainTransactions: store.activity.filter(
      (entry) =>
        Boolean(entry.transactionHash || entry.tx_hash) &&
        ["confirmed", "finalized", "success", "successful"].includes(
          String(entry.status || entry.transactionStatus || "").toLowerCase(),
        ),
    ).length,
    mockEvents: store.activity.length,
  };
}

export async function resetDemoData() {
  requireDemoMode();
  await clearDemoCertificates();
  const store = emptyStore();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  localStorage.setItem(REVISION_KEY, "0");
  [
    ACCOUNTS_STORAGE_KEY,
    "proofmesh-user",
    "proofmesh-token",
    "proofmesh-refresh",
    "access",
    "refresh",
    "user",
    "proofmesh-cart",
    "proofmesh-delivery-address",
  ].forEach((key) => localStorage.removeItem(key));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
