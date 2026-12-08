
"use client";

import Link from "next/link";
import { useState } from "react";
import { Eye, EyeOff, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { GoogleLogin } from "@react-oauth/google";
import AdminToast from "../admin/components/AdminToast";

import {
  loginUser,
  saveAuthSession,
  googleLogin,
  normalizeRole,
} from "../../services/authService";

export default function LoginPage() {
  const [form, setForm] = useState({
    username: "",
    password: "",
  });

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const router = useRouter();

  // Redirect according to the authenticated user's role
  function redirectByRole(user) {
    const role = normalizeRole(user?.role);

    if (role === "manufacturer") {
      router.replace("/admin");
      return;
    }

    if (role === "buyer") {
      router.replace("/buyer");
      return;
    }

    throw new Error(
      "Your account role is not recognized. Please contact the administrator.",
    );
  }

  // Normal username/password login
  async function submit(event) {
    event.preventDefault();

    if (busy) return;

    setError("");
    setBusy(true);

    try {
      const data = await loginUser({
        username: form.username.trim(),
        password: form.password,
      });

      const user = saveAuthSession(data);

      redirectByRole(user);
    } catch (requestError) {
      setError(
        requestError?.message ||
          "Unable to login. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  // Google login
  async function handleGoogleSuccess(response) {
    if (busy) return;

    setError("");
    setBusy(true);

    try {
      if (!response?.credential) {
        throw new Error("Google authentication failed.");
      }

      const data = await googleLogin(response.credential);

      const user = saveAuthSession(data);

      redirectByRole(user);
    } catch (requestError) {
      setError(
        requestError?.message ||
          "Google login failed. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-[100svh] items-center justify-center overflow-x-hidden px-3 py-3 sm:px-5 lg:h-[100svh] lg:min-h-0 lg:overflow-hidden">
      <AdminToast
        message={error}
        type="error"
        onDismiss={() => setError("")}
      />

      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl lg:h-[calc(100svh-32px)] lg:max-h-[760px] lg:grid-cols-2">

        {/* LEFT SIDE - BRANDING */}

        <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 p-10 text-white lg:flex">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15">
                <ShieldCheck size={27} />
              </div>

              <span className="text-xl font-black tracking-wide">
                ProofMesh Mart
              </span>
            </div>

            <div className="mt-20">
              <p className="text-sm font-bold uppercase tracking-[0.25em] text-blue-200">
                Trusted Steel. Verified Origin.
              </p>

              <h1 className="mt-5 text-4xl font-black leading-tight">
                Every Batch Has a Story.
                <span className="mt-2 block text-blue-300">
                  Verify It.
                </span>
              </h1>

              <p className="mt-6 max-w-sm text-sm leading-7 text-blue-100/80">
                Discover verified steel materials with blockchain-based
                material passports, certificate verification and transparent
                custody history.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur-sm">
            <div className="flex items-center gap-3">
              <ShieldCheck className="text-emerald-300" size={24} />

              <div>
                <p className="font-bold">Blockchain Verified</p>
                <p className="mt-1 text-xs text-blue-100/70">
                  Transparent material authentication.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT SIDE - LOGIN FORM */}

        <div className="flex min-h-0 items-center justify-center p-4 sm:p-6 lg:p-8">
          <form
            onSubmit={submit}
            className="w-full max-w-md space-y-3"
          >
            <div className="mb-5 text-center lg:text-left">
              <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 lg:hidden">
                <ShieldCheck size={27} />
              </div>

              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-700">
                Welcome Back
              </p>

              <h2 className="mt-2 text-3xl font-black tracking-tight text-slate-900">
                Login to your account
              </h2>

              <p className="mt-2 text-sm text-slate-500">
                Access your ProofMesh Mart account.
              </p>
            </div>

            {/* USERNAME */}

            <div>
              <label
                htmlFor="username"
                className="mb-2 block text-sm font-bold text-slate-700"
              >
                Username
                <span className="ml-1 text-red-500">*</span>
              </label>

              <input
                id="username"
                type="text"
                required
                autoComplete="username"
                placeholder="Enter your username"
                value={form.username}
                disabled={busy}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    username: event.target.value,
                  }))
                }
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-100"
              />
            </div>

            {/* PASSWORD */}

            <div>
              <label
                htmlFor="login-password"
                className="mb-2 block text-sm font-bold text-slate-700"
              >
                Password
                <span className="ml-1 text-red-500">*</span>
              </label>

              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={form.password}
                  disabled={busy}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      password: event.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 pr-12 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-100"
                />

                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    setShowPassword((visible) => !visible)
                  }
                  aria-label={
                    showPassword ? "Hide password" : "Show password"
                  }
                  aria-pressed={showPassword}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-500 hover:bg-slate-200 hover:text-blue-700"
                >
                  {showPassword ? (
                    <EyeOff size={19} />
                  ) : (
                    <Eye size={19} />
                  )}
                </button>
              </div>
            </div>

            {/* FORGOT PASSWORD */}

            <div className="flex justify-end">
              <Link
                href="/forgot-password"
                className="text-sm font-bold text-blue-700 hover:text-blue-900"
              >
                Forgot password?
              </Link>
            </div>

            {/* LOGIN BUTTON */}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-blue-700 px-4 py-3.5 text-sm font-bold text-white shadow-md shadow-blue-200 transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? "Signing in..." : "Login"}
            </button>

            {/* DIVIDER */}

            <div className="flex items-center gap-3 py-1">
              <span className="h-px flex-1 bg-slate-200" />

              <span className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                Or continue with
              </span>

              <span className="h-px flex-1 bg-slate-200" />
            </div>

            {/* GOOGLE LOGIN */}

            <div className="flex w-full justify-center">
              <GoogleLogin
                onSuccess={handleGoogleSuccess}
                onError={() => {
                  setError("Google authentication failed.");
                  setBusy(false);
                }}
                theme="outline"
                size="large"
                text="continue_with"
                shape="rectangular"
                width="320"
              />
            </div>

            {/* REGISTER */}

            <p className="pt-2 text-center text-sm text-slate-500">
              Don't have an account?{" "}
              <Link
                href="/register"
                className="font-bold text-blue-700 hover:text-blue-900"
              >
                Register
              </Link>
            </p>
          </form>
        </div>
      </div>
    </main>
  );
}
