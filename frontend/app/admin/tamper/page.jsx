
"use client";

import { useEffect, useState } from "react";
import {
  getRegisteredBatches,
  tamperTestCertificate,
} from "../../../services/productService";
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

function HashCard({ title, hash, color }) {
  const styles = {
    blue: "border-blue-200 bg-blue-50",
    purple: "border-purple-200 bg-purple-50",
  };

  const textStyles = {
    blue: "text-blue-700",
    purple: "text-purple-700",
  };

  return (
    <div className={`min-w-0 rounded-xl border p-3 ${styles[color]}`}>
      <p className={`text-[11px] font-bold uppercase ${textStyles[color]}`}>
        {title}
      </p>

      <p className="mt-2 break-all font-mono text-[10px] leading-4 text-slate-800">
        {hash || "Waiting for hash..."}
      </p>
    </div>
  );
}

function TamperSimulationContent() {
  const [testBatches, setTestBatches] = useState([]);
  const [selectedBatch, setSelectedBatch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [tampering, setTampering] = useState(false);
  const [replacementFile, setReplacementFile] = useState(null);
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState("");

  const dataVersion = useDemoDataVersion();

  useEffect(() => {
    let active = true;

    getRegisteredBatches(getAccessToken())
      .then((batches) => {
        if (active) {
          setTestBatches(batches.filter(isDesignatedTestBatch));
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

  const resetResult = () => {
    setResult(null);
    setMessage("");
  };

  const runSimulation = async () => {
    if (!selectedBatch) return;

    setTampering(true);
    resetResult();

    try {
      if (!DEMO_MODE) {
        if (!replacementFile) {
          throw new Error("Please select a modified PDF.");
        }

        const response = await tamperTestCertificate(
          selectedBatch,
          replacementFile,
          getAccessToken()
        );

        setResult(response);
      } else {
        await tamperDemoTestCertificate(selectedBatch);
        setMessage(
          "Demo PDF modified locally. Hash verification was not performed."
        );
      }
    } catch (error) {
      setMessage(error.message);
    } finally {
      setTampering(false);
    }
  };

  const originalHash = result?.original_hash || "";
  const newHash = result?.new_file_hash || "";

  const hashesMatch =
    originalHash && newHash
      ? originalHash.toLowerCase() === newHash.toLowerCase()
      : null;

  const tamperingDetected =
    result?.tampering_detected ??
    (hashesMatch === null ? null : !hashesMatch);

  const status =
    !result
      ? "waiting"
      : hashesMatch === null
        ? "unavailable"
        : tamperingDetected
          ? "tampered"
          : "matched";

  const statusStyles = {
    waiting: {
      bg: "border-slate-200 bg-slate-50",
      icon: "⏳",
      title: "WAITING FOR TEST",
      description: "Select a batch and upload a modified PDF.",
      text: "text-slate-700",
    },
    unavailable: {
      bg: "border-amber-300 bg-amber-50",
      icon: "⚠️",
      title: "RESULT UNAVAILABLE",
      description: "The backend did not return both hashes.",
      text: "text-amber-800",
    },
    tampered: {
      bg: "border-red-300 bg-red-50",
      icon: "🚨",
      title: "TAMPERING DETECTED",
      description: "Modified certificate hash does not match.",
      text: "text-red-700",
    },
    matched: {
      bg: "border-green-300 bg-green-50",
      icon: "✓",
      title: "CERTIFICATE VERIFIED",
      description: "Original and modified hashes are identical.",
      text: "text-green-700",
    },
  };

  const currentStatus = statusStyles[status];

  return (
    <main className="flex h-full min-h-0 flex-col overflow-hidden bg-slate-50 px-3 py-2 lg:px-4">

      {/* HEADER */}
      <header className="mb-2 flex shrink-0 items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-red-100 px-2 py-1 text-lg">
              🛡️
            </span>

            <h1 className="text-lg font-extrabold text-slate-900">
              Tamper Simulation
            </h1>
          </div>

          <p className="mt-1 text-[11px] text-slate-500">
            Verify certificate integrity using SHA-256.
          </p>
        </div>

        <span className="rounded-full border border-orange-200 bg-orange-50 px-2.5 py-1 text-[10px] font-bold text-orange-700">
          TEST ONLY
        </span>
      </header>

      {loadError && (
        <div className="mb-2 shrink-0 rounded-lg bg-red-50 p-2 text-xs text-red-700">
          {loadError}
        </div>
      )}

      {/* TWO COLUMN LAYOUT */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[0.8fr_1.5fr]">

        {/* LEFT PANEL */}
        <section className="flex min-h-0 flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">

          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-red-600">
              STEP 01
            </p>

            <h2 className="mt-1 text-base font-bold text-slate-900">
              Run Tamper Test
            </h2>

            <p className="text-[11px] text-slate-500">
              Select a test batch and replace its certificate.
            </p>
          </div>

          {/* BATCH */}
          <div>
            <label className="text-xs font-semibold text-slate-700">
              Select Test Batch
            </label>

            <select
              value={selectedBatch}
              disabled={loading || tampering || !testBatches.length}
              onChange={(event) => {
                setSelectedBatch(event.target.value);
                setReplacementFile(null);
                resetResult();
              }}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs outline-none focus:border-red-500 disabled:bg-slate-100"
            >
              <option value="">
                {loading ? "Loading batches..." : "Choose a test batch"}
              </option>

              {testBatches.map((batch) => (
                <option key={batch.id} value={batch.batchCode}>
                  {batch.batchCode}
                </option>
              ))}
            </select>

            {!loading && !testBatches.length && (
              <p className="mt-1 text-[10px] text-amber-700">
                No test batches found. Mark a batch as test in Django Admin.
              </p>
            )}
          </div>

          {/* PDF UPLOAD */}
          {!DEMO_MODE && (
            <div>
              <p className="text-xs font-semibold text-slate-700">
                Modified Certificate
              </p>

              <label className="mt-1.5 flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-3 py-3 hover:border-red-400 hover:bg-red-50">
                <span className="text-2xl">📄</span>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-slate-700">
                    {replacementFile
                      ? replacementFile.name
                      : "Choose replacement PDF"}
                  </p>

                  <p className="text-[10px] text-slate-400">
                    PDF · Maximum 10 MB
                  </p>
                </div>

                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  disabled={!selectedBatch || tampering}
                  onChange={(event) => {
                    const file = event.target.files?.[0] || null;

                    if (file && file.size > 10 * 1024 * 1024) {
                      setReplacementFile(null);
                      setMessage("PDF must be 10 MB or smaller.");
                      event.target.value = "";
                      return;
                    }

                    setReplacementFile(file);
                    resetResult();
                  }}
                />
              </label>
            </div>
          )}

          {/* RUN BUTTON */}
          <button
            type="button"
            onClick={runSimulation}
            disabled={
              !selectedBatch ||
              loading ||
              tampering ||
              (!DEMO_MODE && !replacementFile)
            }
            className="w-full rounded-lg bg-gradient-to-r from-red-600 to-rose-600 px-3 py-3 text-xs font-bold text-white shadow-sm transition hover:from-red-700 hover:to-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {tampering
              ? "⏳ Processing..."
              : "⚡ Run Tamper Simulation"}
          </button>

          {message && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800">
              {message}
            </div>
          )}

          {/* SAFETY */}
          <div className="mt-auto rounded-lg border border-blue-100 bg-blue-50 p-3">
            <p className="text-xs font-bold text-blue-800">
              🔒 Safety Protection
            </p>

            <p className="mt-1 text-[11px] leading-4 text-blue-700">
              Only designated test batches can be modified. No blockchain
              transaction is submitted by this simulation.
            </p>
          </div>
        </section>

        {/* RIGHT PANEL */}
        <section className="flex min-h-0 min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">

          {/* RESULT HEADER */}
          <div className="flex shrink-0 items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-blue-600">
                STEP 02
              </p>

              <h2 className="text-base font-bold text-slate-900">
                Verification Result
              </h2>
            </div>

            <span className="max-w-28 truncate rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600">
              {result?.batch_code || selectedBatch || "No batch"}
            </span>
          </div>

          {/* STATUS */}
          <div className={`shrink-0 rounded-xl border-2 p-3 text-center ${currentStatus.bg}`}>
            <div className="text-3xl">
              {tampering ? "⏳" : currentStatus.icon}
            </div>

            <h3 className={`mt-1 text-lg font-black ${currentStatus.text}`}>
              {tampering ? "PROCESSING..." : currentStatus.title}
            </h3>

            <p className="text-[11px] text-slate-600">
              {tampering
                ? "Calculating modified PDF hash..."
                : currentStatus.description}
            </p>
          </div>

          {/* HASH CARDS */}
          <div className="grid shrink-0 grid-cols-2 gap-2">
            <HashCard
              title="Original Hash"
              hash={originalHash}
              color="blue"
            />

            <HashCard
              title="Modified Hash"
              hash={newHash}
              color="purple"
            />
          </div>

          {/* COMPARISON */}
          <div className="shrink-0 rounded-xl border border-slate-200 p-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-800">
                SHA-256 Comparison
              </h3>

              <span
                className={`rounded-full px-3 py-1 text-[10px] font-bold ${
                  hashesMatch === null
                    ? "bg-amber-100 text-amber-700"
                    : hashesMatch
                      ? "bg-green-100 text-green-700"
                      : "bg-red-100 text-red-700"
                }`}
              >
                {hashesMatch === null
                  ? "NOT AVAILABLE"
                  : hashesMatch
                    ? "MATCH"
                    : "MISMATCH"}
              </span>
            </div>

            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all ${
                  hashesMatch === null
                    ? "w-0 bg-amber-500"
                    : hashesMatch
                      ? "w-full bg-green-500"
                      : "w-full bg-red-500"
                }`}
              />
            </div>

            <p className="mt-2 text-[11px] leading-4 text-slate-600">
              {hashesMatch === null
                ? "Run the test to compare both certificate hashes."
                : hashesMatch
                  ? "Both hashes are identical. No hash difference was detected."
                  : "Hashes are different. The modified certificate does not match the original."}
            </p>
          </div>

          {/* DATABASE AND BLOCKCHAIN */}
          <div className="grid shrink-0 grid-cols-2 gap-2">
            <div className="rounded-lg border border-green-200 bg-green-50 p-2.5">
              <p className="text-[10px] font-bold text-green-800">
                ORIGINAL HASH
              </p>

              <p className="mt-1 text-xs font-bold text-green-700">
                Retained in database
              </p>

              <p className="mt-1 text-[10px] leading-4 text-green-700">
                The stored hash is not updated by this endpoint.
              </p>
            </div>

            <div className="rounded-lg border border-blue-200 bg-blue-50 p-2.5">
              <p className="text-[10px] font-bold text-blue-800">
                BLOCKCHAIN
              </p>

              <p className="mt-1 text-xs font-bold text-blue-700">
                No new transaction
              </p>

              <p className="mt-1 text-[10px] leading-4 text-blue-700">
                This simulation does not submit a chain update.
              </p>
            </div>
          </div>

          {/* SHORT EXPLANATION */}
          <div className="mt-auto flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
            <p className="max-w-[75%] text-[10px] leading-4 text-slate-500">
              SHA-256 creates a fingerprint of the PDF. A changed PDF
              normally produces a different hash. This page compares
              returned hashes; it does not independently read Sepolia.
            </p>

            {result?.file_url && (
              <a
                href={result.file_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[10px] font-bold text-blue-700 hover:text-blue-900"
              >
                Open PDF ↗
              </a>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

export default function ManufacturerTamperPage() {
  return (
    <RoleRouteGuard allowedRoles={["admin"]}>
      <TamperSimulationContent />
    </RoleRouteGuard>
  );
}
