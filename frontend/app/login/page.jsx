"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import AdminToast from "../manufacturer/components/AdminToast";
import { loginUser, saveAuthSession } from "../../services/authService";

export default function LoginPage() {
  const [form, setForm] = useState({ username: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);

    try {
      const data = await loginUser({
        username: form.username.trim(),
        password: form.password,
      });
      const user = saveAuthSession(data);
      router.replace(user.role === "manufacturer" ? "/manufacturer" : "/buyer");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="container-page grid min-h-[65vh] place-items-center py-12">
      <AdminToast
        message={error}
        type="error"
        onDismiss={() => setError("")}
      />
      <form method="post" onSubmit={submit} className="card w-full max-w-md p-7">
        <p className="font-bold uppercase tracking-widest text-blue-700">
          Welcome back
        </p>
        <h1 className="mt-2 text-3xl font-black">Login</h1>
        <p className="muted mt-2 text-sm">
          Sign in to manage your business or shop for steel.
        </p>

        <label className="mt-6 block text-sm font-bold">
          Username
          <input
            required
            autoComplete="username"
            className="field mt-2"
            value={form.username}
            onChange={(event) =>
              setForm((current) => ({ ...current, username: event.target.value }))
            }
          />
        </label>

        <label className="mt-4 block text-sm font-bold">
          Password
          <input
            required
            type="password"
            autoComplete="current-password"
            className="field mt-2"
            value={form.password}
            onChange={(event) =>
              setForm((current) => ({ ...current, password: event.target.value }))
            }
          />
        </label>

        <div className="mt-3 text-right">
          <Link className="text-sm font-bold text-blue-800" href="/forgot-password">
            Forgot password?
          </Link>
        </div>

        <button disabled={busy} className="btn-primary mt-6 w-full">
          {busy ? "Signing in..." : "Login"}
        </button>

        <div className="mt-6 flex items-center gap-3 text-xs font-semibold uppercase tracking-widest text-slate-400">
          <span className="h-px flex-1 bg-slate-200" />
          <span>Or continue with</span>
          <span className="h-px flex-1 bg-slate-200" />
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            disabled
            title="Google sign-in is not configured yet."
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold text-slate-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span aria-hidden="true" className="text-base font-black text-blue-700">
              G
            </span>
            Continue with Google
          </button>
          <button
            type="button"
            disabled
            title="Facebook sign-in is not configured yet."
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold text-slate-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span aria-hidden="true" className="text-base font-black text-blue-800">
              f
            </span>
            Continue with Facebook
          </button>
        </div>
        <p className="muted mt-3 text-center text-xs">
          Social sign-in will be enabled when backend OAuth is configured.
        </p>

        <p className="muted mt-5 text-center text-sm">
          Don&apos;t have an account?{" "}
          <Link className="font-bold text-blue-800" href="/register">
            Register
          </Link>
        </p>
      </form>
    </section>
  );
}
