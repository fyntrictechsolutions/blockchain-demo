"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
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
    <section className="container-page grid min-h-[65vh] place-items-center py-12">
      <form onSubmit={submit} className="card w-full max-w-md p-7">
        <p className="font-bold uppercase tracking-widest text-blue-700">
          Account recovery
        </p>
        <h1 className="mt-2 text-3xl font-black">Reset password</h1>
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
        <label className="mt-5 block text-sm font-bold">
          Email address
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
        <label className="mt-4 block text-sm font-bold">
          Reset code
          <input
            required
            className="field mt-2"
            value={token}
            onChange={(event) =>
              setForm((current) => ({ ...current, token: event.target.value }))
            }
          />
        </label>
        <label className="mt-4 block text-sm font-bold">
          New password
          <input
            required
            minLength={8}
            type="password"
            autoComplete="new-password"
            className="field mt-2"
            value={form.password}
            onChange={(event) =>
              setForm((current) => ({ ...current, password: event.target.value }))
            }
          />
        </label>
        <label className="mt-4 block text-sm font-bold">
          Confirm new password
          <input
            required
            minLength={8}
            type="password"
            autoComplete="new-password"
            className="field mt-2"
            value={form.confirmPassword}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                confirmPassword: event.target.value,
              }))
            }
          />
        </label>
        <button disabled={busy} className="btn-primary mt-6 w-full">
          {busy ? "Saving..." : "Reset password"}
        </button>
        <Link className="mt-5 block text-center text-sm font-bold text-blue-800" href="/login">
          Back to login
        </Link>
      </form>
    </section>
  );
}
