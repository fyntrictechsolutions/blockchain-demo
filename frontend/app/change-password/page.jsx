"use client";

import Link from "next/link";
import { useState } from "react";
import RoleRouteGuard from "../../components/RoleRouteGuard";
import { changePassword } from "../../services/authService";
import useAuth from "../../services/useAuth";

function ChangePasswordForm() {
  const { role } = useAuth();
  const [form, setForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submit(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (form.newPassword.length < 8) {
      setError("New password must contain at least 8 characters.");
      return;
    }
    if (form.newPassword !== form.confirmPassword) {
      setError("New passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const result = await changePassword({
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
      });
      setMessage(result?.message || "Password changed successfully.");
      setForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="container-page grid min-h-[65vh] place-items-center py-12">
      <form onSubmit={submit} className="card w-full max-w-md p-7">
        <p className="font-bold uppercase tracking-widest text-blue-700">
          Account security
        </p>
        <h1 className="mt-2 text-3xl font-black">Change password</h1>
        {error && (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
            {message}
          </p>
        )}
        {[
          ["currentPassword", "Current password", "current-password"],
          ["newPassword", "New password", "new-password"],
          ["confirmPassword", "Confirm new password", "new-password"],
        ].map(([field, label, autocomplete]) => (
          <label key={field} className="mt-4 block text-sm font-bold">
            {label}
            <input
              required
              minLength={field === "currentPassword" ? undefined : 8}
              type="password"
              autoComplete={autocomplete}
              className="field mt-2"
              value={form[field]}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  [field]: event.target.value,
                }))
              }
            />
          </label>
        ))}
        <button disabled={busy} className="btn-primary mt-6 w-full">
          {busy ? "Saving..." : "Change password"}
        </button>
        <Link
          className="mt-5 block text-center text-sm font-bold text-blue-800"
          href={role === "manufacturer" ? "/manufacturer" : "/buyer"}
        >
          Back to dashboard
        </Link>
      </form>
    </section>
  );
}

export default function ChangePasswordPage() {
  return (
    <RoleRouteGuard allowedRoles={["manufacturer", "buyer"]}>
      <ChangePasswordForm />
    </RoleRouteGuard>
  );
}
