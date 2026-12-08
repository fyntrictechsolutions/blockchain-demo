"use client";

import { useEffect, useState } from "react";
import { AdminNotice, AdminPageHeader } from "../components/AdminOrders";
import { getRegisteredBatches } from "../../../services/productService";
import { tamperTestCertificate } from "../../../services/productService";
import { tamperDemoTestCertificate } from "../../../services/demoDataService";
import { DEMO_MODE } from "../../../services/dataMode";
import useDemoDataVersion from "../../../services/useDemoDataVersion";
import { getAccessToken } from "../../../services/authService";
import RoleRouteGuard from "../../../components/RoleRouteGuard";

function isDesignatedTestBatch(batch) {
  return (
    batch.is_test_batch === true ||
    batch.batch_is_test === true ||
    batch.isTestBatch === true ||
    batch.test_batch === true ||
    String(batch.environment || "").toLowerCase() === "test"
  );
}

function TamperSimulationContent() {
  const [testBatches, setTestBatches] = useState([]);
  const [selectedBatch, setSelectedBatch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [tampering, setTampering] = useState(false);
  const [replacementFile, setReplacementFile] = useState(null);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("info");
  const dataVersion = useDemoDataVersion();

  useEffect(() => {
    let active = true;
    const token = getAccessToken();

    getRegisteredBatches(token)
      .then((batches) => {
        if (active) {
          setTestBatches(batches.filter(isDesignatedTestBatch));
          setLoadError("");
        }
      })
      .catch((error) => {
        if (active) setLoadError(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dataVersion]);

  const runDemoTamper = async () => {
    if (!selectedBatch) return;
    setTampering(true);
    setMessage("");
    try {
      if (!DEMO_MODE) {
        if (!replacementFile) throw new Error("Select a modified PDF replacement.");
        await tamperTestCertificate(selectedBatch, replacementFile, getAccessToken());
        setMessage(
          "The test PDF was replaced on the backend. The original on-chain certificate hash was not changed.",
        );
        setMessageType("warning");
        return;
      }
      await tamperDemoTestCertificate(selectedBatch);
      setMessage(
        "The designated demo PDF was modified in this browser. No certificate verification or blockchain transaction was performed.",
      );
      setMessageType("warning");
    } catch (error) {
      setMessage(error.message);
      setMessageType("error");
    } finally {
      setTampering(false);
    }
  };

  return (
    <>
      <AdminPageHeader
        title="Tamper Simulation"
        description="Controlled certificate-tampering tests must use backend-designated test batches only."
      />
      <section className="rounded-xl border border-red-200 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-bold text-gray-900">
          Certificate Tamper Simulation
        </h2>
        <p className="mt-2 text-sm text-gray-500">
          {DEMO_MODE
            ? "Only a batch explicitly designated as a demo test batch can have its local PDF modified. This does not test blockchain verification."
            : "Production certificates are never selectable or modified by this page. The backend must expose a controlled test-only endpoint."}
        </p>

        {loading && (
          <p className="mt-5 rounded-lg bg-blue-50 p-4 text-sm text-blue-800">
            Loading designated test batches...
          </p>
        )}
        {loadError && (
          <AdminNotice
            message={`Unable to load batches: ${loadError}`}
            type="error"
          />
        )}

        {!loading && !loadError && (
          <label className="mt-5 block text-sm font-medium text-gray-700">
            Designated test batch
            <select
              value={selectedBatch}
              onChange={(event) => setSelectedBatch(event.target.value)}
              disabled={!testBatches.length}
              className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-3 disabled:bg-gray-100"
            >
              <option value="">Select a designated test batch</option>
              {testBatches.map((batch) => (
                <option key={batch.id} value={batch.batchCode}>
                  {batch.batchCode}
                </option>
              ))}
            </select>
            {!testBatches.length && (
              <span className="mt-2 block text-sm text-amber-800">
                No batches are marked as test batches.
              </span>
            )}
          </label>
        )}

        {!DEMO_MODE && (
          <label className="mt-5 block text-sm font-medium text-gray-700">
            Modified PDF
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="mt-1 block w-full rounded-lg border border-gray-300 bg-white p-3"
              onChange={(event) => setReplacementFile(event.target.files?.[0] || null)}
              disabled={!selectedBatch}
            />
          </label>
        )}

        <button
          type="button"
          onClick={runDemoTamper}
          disabled={!selectedBatch || loading || tampering || (!DEMO_MODE && !replacementFile)}
          className="mt-4 rounded-lg bg-red-600 px-5 py-3 font-semibold text-white text-opacity-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {tampering
            ? "Updating test PDF..."
            : DEMO_MODE
              ? "Modify test PDF locally (demo)"
              : "Replace test certificate PDF"}
        </button>

        <div className="mt-5">
          <AdminNotice
            message={
              message ||
                (DEMO_MODE
                  ? "Demo tampering changes only the IndexedDB copy of a designated test PDF. No verification result is simulated."
                  : "Simulation is disabled until the backend provides a controlled test-only tamper endpoint.")
            }
            type={message ? messageType : "warning"}
          />
        </div>
      </section>
    </>
  );
}

export default function ManufacturerTamperPage() {
  return (
    <RoleRouteGuard allowedRoles={["manufacturer"]} requireOwner>
      <TamperSimulationContent />
    </RoleRouteGuard>
  );
}
