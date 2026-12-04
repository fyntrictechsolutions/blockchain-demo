"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { resetPassword } from "../../services/authService";

function getLocationSearch() {
  return typeof window === "undefined" ? "" : window.location.search;
}

function subscribeToLocationSearch(callback) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}

export default function ResetPasswordPage() {
  const router = useRouter();
  const locationSearch = useSyncExternalStore(
    subscribeToLocationSearch,
    getLocationSearch,
    () => "",
  );
  const params = new URLSearchParams(locationSearch);
  const [form, setForm] = useState({
    email: null,
    token: null,
    password: "",
    confirmPassword: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [visiblePasswords, setVisiblePasswords] = useState({
    password: false,
    confirmPassword: false,
  });
  const email = form.email ?? params.get("email") ?? "";
  const token = form.token ?? params.get("token") ?? "";

  async function submit(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (form.password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const result = await resetPassword({
        email: email.trim(),
        token: token.trim(),
        password: form.password,
      });
      setMessage(result?.message || "Password reset successfully.");
      window.setTimeout(() => router.push("/login"), 900);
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
          Account recovery
        </p>
        <h1 className="col-span-full text-2xl font-black">Reset password</h1>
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
        <label className="block text-sm font-bold">
          Email address<span className="required-indicator" aria-hidden="true">*</span>
          <input
            required
            type="email"
            autoComplete="email"
            className="field mt-2"
            value={email}
            onChange={(event) =>
              setForm((current) => ({ ...current, email: event.target.value }))
            }
          />
        </label>
        <label className="block text-sm font-bold">
          Reset code<span className="required-indicator" aria-hidden="true">*</span>
          <input
            required
            className="field mt-2"
            value={token}
            onChange={(event) =>
              setForm((current) => ({ ...current, token: event.target.value }))
            }
          />
        </label>
        {[
          ["password", "New password"],
          ["confirmPassword", "Confirm new password"],
        ].map(([field, label]) => (
          <div key={field}>
            <label htmlFor={`reset-${field}`} className="block text-sm font-bold">
              {label}<span className="required-indicator" aria-hidden="true">*</span>
            </label>
            <div className="relative mt-2">
              <input
                id={`reset-${field}`}
                required
                minLength={8}
                type={visiblePasswords[field] ? "text" : "password"}
                autoComplete="new-password"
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
                aria-pressed={visiblePasswords[field]}
                className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                {visiblePasswords[field] ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>
        ))}
        <button disabled={busy} className="btn-primary col-span-full w-full">
          {busy ? "Saving..." : "Reset password"}
        </button>
        <Link className="block text-center text-sm font-bold text-blue-800 sm:col-span-full" href="/login">
          Back to login
        </Link>
      </form>
    </section>
  );
}
