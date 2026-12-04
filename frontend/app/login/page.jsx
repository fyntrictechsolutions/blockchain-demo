"use client";

import Link from "next/link";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useRouter } from "next/navigation";
import AdminToast from "../manufacturer/components/AdminToast";
import { loginUser, saveAuthSession } from "../../services/authService";

export default function LoginPage() {
  const [form, setForm] = useState({ username: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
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
    <section className="container-page grid min-h-[65vh] place-items-center py-6 sm:py-8">
      <AdminToast
        message={error}
        type="error"
        onDismiss={() => setError("")}
      />
      <form method="post" onSubmit={submit} className="card grid w-full max-w-2xl grid-cols-1 gap-x-5 gap-y-3 p-5 sm:grid-cols-2 sm:p-6">
        <p className="col-span-full font-bold uppercase tracking-widest text-blue-700">
          Welcome back
        </p>
        <h1 className="col-span-full text-2xl font-black">Login</h1>
        <p className="muted col-span-full text-sm">
          Sign in to manage your business or shop for steel.
        </p>

        <label className="block text-sm font-bold">
          Username<span className="required-indicator" aria-hidden="true">*</span>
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

        <div>
          <label className="block text-sm font-bold" htmlFor="login-password">
          Password<span className="required-indicator" aria-hidden="true">*</span>
          </label>
          <div className="relative mt-2">
            <input
              id="login-password"
              required
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              className="field pr-11"
              value={form.password}
              onChange={(event) =>
                setForm((current) => ({ ...current, password: event.target.value }))
              }
            />
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>

        <div className="col-span-full text-right">
          <Link className="text-sm font-bold text-blue-800" href="/forgot-password">
            Forgot password?
          </Link>
        </div>

        <button disabled={busy} className="btn-primary col-span-full w-full">
          {busy ? "Signing in..." : "Login"}
        </button>

        <div className="col-span-full flex items-center gap-3 text-xs font-semibold uppercase tracking-widest text-slate-400">
          <span className="h-px flex-1 bg-slate-200" />
          <span>Or continue with</span>
          <span className="h-px flex-1 bg-slate-200" />
        </div>

        <div className="col-span-full grid gap-3 sm:grid-cols-2">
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
        <p className="muted col-span-full text-center text-xs">
          Social sign-in will be enabled when backend OAuth is configured.
        </p>

        <p className="muted col-span-full text-center text-sm">
          Don&apos;t have an account?{" "}
          <Link className="font-bold text-blue-800" href="/register">
            Register
          </Link>
        </p>
      </form>
    </section>
  );
}
