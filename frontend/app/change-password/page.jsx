"use client";

import Link from "next/link";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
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
  const [visiblePasswords, setVisiblePasswords] = useState({});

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
    <section className="container-page grid min-h-[65vh] place-items-center py-6 sm:py-8">
      <form onSubmit={submit} className="card grid w-full max-w-2xl grid-cols-1 gap-x-5 gap-y-3 p-5 sm:grid-cols-2 sm:p-6">
        <p className="col-span-full font-bold uppercase tracking-widest text-blue-700">
          Account security
        </p>
        <h1 className="col-span-full text-2xl font-black">Change password</h1>
        {error && (
          <p role="alert" className="col-span-full rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="col-span-full rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
            {message}
          </p>
        )}
        {[
          ["currentPassword", "Current password", "current-password"],
          ["newPassword", "New password", "new-password"],
          ["confirmPassword", "Confirm new password", "new-password"],
        ].map(([field, label, autocomplete]) => (
          <div key={field}>
            <label htmlFor={`password-${field}`} className="block text-sm font-bold">
            {label}<span className="required-indicator" aria-hidden="true">*</span>
            </label>
            <div className="relative mt-2">
              <input
                id={`password-${field}`}
                required
                minLength={field === "currentPassword" ? undefined : 8}
                type={visiblePasswords[field] ? "text" : "password"}
                autoComplete={autocomplete}
                className="field pr-11"
                value={form[field]}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    [field]: event.target.value,
                  }))
                }
              />
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() =>
                  setVisiblePasswords((current) => ({
                    ...current,
                    [field]: !current[field],
                  }))
                }
                aria-label={`${visiblePasswords[field] ? "Hide" : "Show"} ${label.toLowerCase()}`}
                aria-pressed={Boolean(visiblePasswords[field])}
                className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                {visiblePasswords[field] ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>
        ))}
        <button disabled={busy} className="btn-primary col-span-full w-full">
          {busy ? "Saving..." : "Change password"}
        </button>
        <Link
          className="col-span-full block text-center text-sm font-bold text-blue-800"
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
