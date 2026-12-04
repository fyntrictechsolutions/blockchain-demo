"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AdminNotice, AdminPageHeader } from "../components/AdminOrders";
import { DEMO_MODE } from "../../../services/dataMode";
import { resetDemoData } from "../../../services/demoDataService";
import useAuth from "../../../services/useAuth";

function SettingsField({ label, value }) {
  return (
    <label className="block text-sm font-medium text-gray-700">
      {label}
      <input
        readOnly
        value={value || ""}
        placeholder="Not provided by the backend"
        className="mt-1 w-full rounded-lg border border-gray-300 bg-gray-50 p-3 text-gray-700"
      />
    </label>
  );
}

export default function AdminSettingsPage() {
  const router = useRouter();
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState("");
  const { user: profile } = useAuth();

  const fullName = profile
    ? [profile.first_name, profile.last_name].filter(Boolean).join(" ") ||
      profile.name ||
      profile.full_name ||
      profile.username ||
      ""
    : "";
  const role = profile?.role || "";
  const companyValue =
    profile?.company_name || profile?.company?.name || profile?.company || "";
  const company =
    typeof companyValue === "string" || typeof companyValue === "number"
      ? String(companyValue)
      : "";

  async function handleResetDemoData() {
    if (
      !window.confirm(
        "Clear all demo products, grades, batches, PDFs, orders, demo accounts, cart data, and sign-in state from this browser?",
      )
    ) {
      return;
    }

    setResetting(true);
    setResetError("");
    try {
      await resetDemoData();
      window.dispatchEvent(new Event("proofmesh-auth-change"));
      router.replace("/login");
    } catch (error) {
      setResetError(error.message);
    } finally {
      setResetting(false);
    }
  }

  return (
    <>
      <AdminPageHeader
        title="Settings"
        description="Review your Manufacturer and company profile information."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="text-xl font-bold text-gray-900">Manufacturer Profile</h2>
          <p className="mt-1 text-sm text-gray-500">
            Read-only profile information returned at sign-in.
          </p>
          <div className="mt-5 space-y-4">
            <SettingsField label="Name" value={fullName} />
            <SettingsField label="Email" value={profile?.email} />
            <SettingsField label="Role" value={role.toUpperCase()} />
            <Link
              href="/change-password"
              className="inline-flex rounded-lg border border-blue-200 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50"
            >
              Change password
            </Link>
          </div>
        </section>
        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="text-xl font-bold text-gray-900">
            Company / Platform Information
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            These values are shown only when provided by the account or platform
            API; this page does not invent editable settings.
          </p>
          <div className="mt-5 space-y-4">
            <SettingsField label="Company" value={company} />
            <SettingsField
              label="Industry"
              value={profile?.industry || profile?.company?.industry}
            />
            <SettingsField
              label="Location"
              value={profile?.location || profile?.company?.location}
            />
          </div>
        </section>
      </div>
      {DEMO_MODE && (
        <section className="mt-6 rounded-xl border border-amber-200 bg-white p-5 shadow-sm">
          <h2 className="text-xl font-bold text-gray-900">Demo Data</h2>
          <p className="mt-2 text-sm text-gray-600">
            Demo data is stored in this browser. Reset permanently removes local
            products, grades, batches, PDF certificates, orders, demo accounts,
            cart contents, and sign-in state. No backend or blockchain records
            are affected.
          </p>
          {resetError && (
            <div className="mt-4">
              <AdminNotice message={resetError} type="error" />
            </div>
          )}
          <button
            type="button"
            onClick={handleResetDemoData}
            disabled={resetting}
            className="mt-4 rounded-lg bg-red-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
          >
            {resetting ? "Resetting demo data..." : "Reset all demo data"}
          </button>
        </section>
      )}
    </>
  );
}
