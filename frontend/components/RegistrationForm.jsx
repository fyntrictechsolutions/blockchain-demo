
"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Eye,
  EyeOff,
  ShieldCheck,
} from "lucide-react";

import AdminToast from "../app/manufacturer/components/AdminToast";

import {
  loginUser,
  normalizeRole,
  registerUser,
  saveAuthSession,
} from "../services/authService";

import { DEMO_MODE } from "../services/dataMode";

export default function RegistrationForm() {
  const router = useRouter();

  const [form, setForm] = useState({
    username: "",
    email: "",
    password: "",
    confirmPassword: "",
    role: "buyer",
    phone_number: "",
    company_name: "",
  });

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] =
    useState(false);

  // Handle input changes
  function handleChange(event) {
    const { name, value } = event.target;

    setForm((current) => ({
      ...current,
      [name]: value,
    }));
  }

  // Handle registration
  async function submit(event) {
    event.preventDefault();

    setError("");
    setMessage("");

    // Username validation
    if (form.username.trim().length < 3) {
      setError("Username must contain at least 3 characters.");
      return;
    }

    // Email validation
    if (!form.email.trim()) {
      setError("Email address is required.");
      return;
    }

    // Password validation
    if (form.password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    // Confirm password validation
    if (form.password !== form.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    // Role validation
    if (!["buyer", "manufacturer"].includes(form.role)) {
      setError("Choose Buyer or Manufacturer.");
      return;
    }

    // Phone validation
    if (!form.phone_number.trim()) {
      setError("Phone number is required.");
      return;
    }

    const phone = form.phone_number.trim();
    const digits = phone.replace(/\D/g, "");

    if (
      !/^\+?[0-9().\-\s]+$/.test(phone) ||
      digits.length < 7 ||
      digits.length > 15
    ) {
      setError(
        "Enter a valid phone number containing 7 to 15 digits."
      );
      return;
    }

    // Company validation
    if (!form.company_name.trim()) {
      setError("Company name is required.");
      return;
    }

    setBusy(true);

    try {
      const details = {
        username: form.username.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
        phone_number: form.phone_number.trim(),
        company_name: form.company_name.trim(),
      };

      // Register user through Django API
      const registeredUser = await registerUser(details);

      if (
        normalizeRole(registeredUser.role) !==
        normalizeRole(details.role)
      ) {
        throw new Error(
          "The registered account role did not match your selection."
        );
      }

      // Automatically login after registration
      const session = await loginUser({
        username: details.username,
        password: details.password,
      });

      const user = saveAuthSession(session);

      setMessage("Account created successfully.");

      // Redirect based on account role
      const role = normalizeRole(user.role);

      if (role === "admin" || role === "manufacturer") {
        router.replace("/admin");
      } else if (role === "buyer") {
        router.replace("/buyer");
      } else {
        throw new Error("Your account role is not recognized.");
      }

    } catch (requestError) {
      setError(
        requestError.message ||
        "Registration failed. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-[100svh] items-center justify-center overflow-x-hidden px-3 py-3 sm:px-5 lg:h-[100svh] lg:min-h-0 lg:overflow-hidden">
      {/* Toast notification */}
      <AdminToast
        message={error || message}
        type={error ? "error" : "success"}
        onDismiss={() => {
          setError("");
          setMessage("");
        }}
      />

      <div className="grid w-full max-w-6xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl lg:h-[calc(100svh-32px)] lg:max-h-[760px] lg:grid-cols-[0.9fr_1.1fr]">
        {/* LEFT BRANDING PANEL */}

        <div className="relative hidden min-h-0 flex-col justify-between overflow-hidden bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 p-7 text-white lg:flex">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15">
                <ShieldCheck size={27} />
              </div>

              <span className="text-xl font-black tracking-wide">
                ProofMesh Mart
              </span>
            </div>

            <div className="mt-12">
              <p className="text-sm font-bold uppercase tracking-[0.25em] text-blue-200">
                Join Our Platform
              </p>

              <h1 className="mt-5 text-4xl font-black leading-tight">
                Build Trust.
                <span className="mt-2 block text-blue-300">
                  Verify Every Batch.
                </span>
              </h1>

              <p className="mt-6 max-w-sm text-sm leading-7 text-blue-100/80">
                Join ProofMesh Mart to discover verified steel
                materials, manage products and track material
                passports using blockchain technology.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur-sm">
            <div className="flex items-center gap-3">
              <ShieldCheck
                className="text-emerald-300"
                size={25}
              />

              <div>
                <p className="font-bold">
                  Secure Registration
                </p>

                <p className="mt-1 text-xs text-blue-100/70">
                  Your account connects you to a transparent
                  material verification platform.
                </p>
              </div>
            </div>
          </div>

        </div>

        {/* RIGHT REGISTRATION PANEL */}

        <div className="flex min-h-0 items-center justify-center p-3 sm:p-4 lg:overflow-hidden lg:p-5">
          <form
            method="post"
            onSubmit={submit}
            className="w-full max-w-xl space-y-2"
          >

            {/* Heading */}

            <div className="mb-2 text-center lg:text-left">

              <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-700 lg:hidden">
                <ShieldCheck size={25} />
              </div>

              <h2 className="mt-1 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
                Create Your Account
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Register to access your ProofMesh Mart account.
              </p>

            </div>

            {/* Demo mode information */}

            {DEMO_MODE && (
              <div className="rounded-lg bg-blue-50 p-2.5 text-xs text-blue-900">
                Demo mode is enabled. Accounts and passwords
                are stored locally in this browser.
              </div>
            )}

            {/* Account role */}

            <div>
              <label
                htmlFor="role"
                className="mb-1.5 block text-sm font-bold text-slate-700"
              >
                Account Role
                <span className="ml-1 text-red-500">*</span>
              </label>

              <select
                id="role"
                name="role"
                required
                value={form.role}
                onChange={handleChange}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-100"
              >
                <option value="buyer">Buyer</option>
                <option value="manufacturer">
                  Manufacturer / Admin
                </option>
              </select>
            </div>

            {form.role === "manufacturer" && (
              <p className="rounded-lg bg-blue-50 p-2 text-xs text-blue-800">
                Manufacturer accounts can manage their own
                company's products and batches. Platform owner
                access is assigned separately.
              </p>
            )}

            {/* Username and Email */}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">

              <div>
                <label
                  htmlFor="username"
                  className="mb-1.5 block text-sm font-bold text-slate-700"
                >
                  Username
                  <span className="ml-1 text-red-500">*</span>
                </label>

                <input
                  id="username"
                  required
                  minLength={3}
                  name="username"
                  autoComplete="username"
                  placeholder="Enter username"
                  value={form.username}
                  onChange={handleChange}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm outline-none transition focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-100"
                />
              </div>

              <div>
                <label
                  htmlFor="email"
                  className="mb-1.5 block text-sm font-bold text-slate-700"
                >
                  Email Address
                  <span className="ml-1 text-red-500">*</span>
                </label>

                <input
                  id="email"
                  required
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="Enter email"
                  value={form.email}
                  onChange={handleChange}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm outline-none transition focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-100"
                />
              </div>

            </div>

            {/* Phone and Company */}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">

              <div>
                <label
                  htmlFor="phone_number"
                  className="mb-1.5 block text-sm font-bold text-slate-700"
                >
                  Phone Number
                  <span className="ml-1 text-red-500">*</span>
                </label>

                <input
                  id="phone_number"
                  required
                  name="phone_number"
                  type="tel"
                  autoComplete="tel"
                  maxLength={20}
                  placeholder="+91 9876543210"
                  value={form.phone_number}
                  onChange={handleChange}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm outline-none transition focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-100"
                />
              </div>

              <div>
                <label
                  htmlFor="company_name"
                  className="mb-1.5 block text-sm font-bold text-slate-700"
                >
                  Company Name
                  <span className="ml-1 text-red-500">*</span>
                </label>

                <input
                  id="company_name"
                  required
                  name="company_name"
                  autoComplete="organization"
                  placeholder={
                    form.role === "manufacturer"
                      ? "Your steel company"
                      : "Your company"
                  }
                  value={form.company_name}
                  onChange={handleChange}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm outline-none transition focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-100"
                />
              </div>

            </div>

            {/* Password and Confirm Password */}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">

              {/* Password */}

              <div className="min-w-0">
                <label
                  htmlFor="register-password"
                  className="mb-1.5 block text-sm font-bold text-slate-700"
                >
                  Password
                  <span className="ml-1 text-red-500">*</span>
                </label>

                <div className="relative">

                  <input
                    id="register-password"
                    required
                    type={showPassword ? "text" : "password"}
                    name="password"
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    value={form.password}
                    onChange={handleChange}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 pr-10 text-sm outline-none transition focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-100"
                  />

                  <button
                    type="button"
                    onClick={() =>
                      setShowPassword((visible) => !visible)
                    }
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    aria-pressed={showPassword}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-500 hover:bg-slate-200 hover:text-blue-700"
                  >
                    {showPassword ? (
                      <EyeOff size={17} />
                    ) : (
                      <Eye size={17} />
                    )}
                  </button>

                </div>
              </div>

              {/* Confirm Password */}

              <div className="min-w-0">
                <label
                  htmlFor="register-confirm-password"
                  className="mb-1.5 block text-sm font-bold text-slate-700"
                >
                  Confirm Password
                  <span className="ml-1 text-red-500">*</span>
                </label>

                <div className="relative">

                  <input
                    id="register-confirm-password"
                    required
                    type={
                      showConfirmPassword ? "text" : "password"
                    }
                    name="confirmPassword"
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Re-enter password"
                    value={form.confirmPassword}
                    onChange={handleChange}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 pr-10 text-sm outline-none transition focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-100"
                  />

                  <button
                    type="button"
                    onClick={() =>
                      setShowConfirmPassword((visible) => !visible)
                    }
                    aria-label={
                      showConfirmPassword
                        ? "Hide password"
                        : "Show password"
                    }
                    aria-pressed={showConfirmPassword}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-500 hover:bg-slate-200 hover:text-blue-700"
                  >
                    {showConfirmPassword ? (
                      <EyeOff size={17} />
                    ) : (
                      <Eye size={17} />
                    )}
                  </button>

                </div>
              </div>

            </div>

            {/* Selected role information */}

            <div className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-1.5">
              <p className="text-xs text-slate-600">
                Selected account type
              </p>

              <p className="mt-0.5 text-sm font-bold text-blue-800">
                {form.role === "manufacturer"
                  ? "Manufacturer / Admin"
                  : "Buyer"}
              </p>
            </div>

            {/* Submit button */}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-blue-200 transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60" >
              {busy ? "Creating account..." : "Create Account"}
            </button>

            {/* Login link */}

            <p className="pt-1 text-center text-sm text-slate-500">
              Already have an account?{" "}

              <Link
                href="/login"
                className="font-bold text-blue-700 hover:text-blue-900"
              >
                Login
              </Link>
            </p>

          </form>

        </div>

      </div>

    </main>
  );
}
