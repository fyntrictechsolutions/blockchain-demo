const DATABASE_NAME = "proofmesh-demo-certificates";
const DATABASE_VERSION = 1;
const STORE_NAME = "certificates";

function openDatabase() {
  if (typeof window === "undefined" || !window.indexedDB) {
    return Promise.reject(
      new Error("IndexedDB is unavailable; demo PDF certificates cannot be saved."),
    );
  }

  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new Error(
          `Unable to open demo certificate storage: ${request.error?.message || "unknown IndexedDB error"}`,
        ),
      );
  });
}

function runTransaction(mode, operation) {
  return openDatabase().then(
    (database) =>
      new Promise((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, mode);
        const store = transaction.objectStore(STORE_NAME);
        let result;
        try {
          result = operation(store);
        } catch (error) {
          database.close();
          reject(error);
          return;
        }

        transaction.oncomplete = () => {
          database.close();
          resolve(result?.result);
        };
        transaction.onerror = () => {
          database.close();
          reject(
            new Error(
              `Demo certificate storage failed: ${transaction.error?.message || "unknown IndexedDB error"}`,
            ),
          );
        };
        transaction.onabort = () => {
          database.close();
          reject(new Error("Demo certificate storage transaction was aborted."));
        };
      }),
  );
}

export function saveDemoCertificate(id, file) {
  if (!file || typeof file.arrayBuffer !== "function") {
    return Promise.reject(new Error("A PDF file is required for demo storage."));
  }
  return runTransaction("readwrite", (store) => store.put(file, String(id)));
}

export function getDemoCertificate(id) {
  return runTransaction("readonly", (store) => store.get(String(id)));
}

export function deleteDemoCertificate(id) {
  return runTransaction("readwrite", (store) => store.delete(String(id)));
}

export function clearDemoCertificates() {
  return runTransaction("readwrite", (store) => store.clear());
}
