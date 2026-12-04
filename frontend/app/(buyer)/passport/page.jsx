"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DEMO_MODE } from "../../../services/dataMode";

export default function PassportLookupPage() {
  const [batchId, setBatchId] = useState("");
  const router = useRouter();

  function openPassport(event) {
    event.preventDefault();
    const code = batchId.trim();
    if (!code) return;
    router.push(`/passport/${encodeURIComponent(code)}`);
  }

  return (
    <section className="container-page py-12">
      <p className="font-bold uppercase tracking-widest text-blue-700">
        Public material passport
      </p>
      <h1 className="section-title mt-2">Find a batch passport</h1>
      <p className="muted mt-2">
        Enter the batch ID printed on its QR code or certificate.
      </p>
      {DEMO_MODE && (
        <p className="mt-5 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
          Demo only — passport data is stored in this browser and is not
          blockchain-verified.
        </p>
      )}
      <form onSubmit={openPassport} className="card mt-6 max-w-xl p-6">
        <label className="block text-sm font-bold" htmlFor="passport-batch-id">
          Batch ID<span className="required-indicator" aria-hidden="true">*</span>
        </label>
        <input
          id="passport-batch-id"
          required
          value={batchId}
          onChange={(event) => setBatchId(event.target.value)}
          placeholder="e.g. PM-2026-004"
          className="field mt-2"
        />
        <button type="submit" className="btn-primary mt-4">
          View passport
        </button>
      </form>
    </section>
  );
}
