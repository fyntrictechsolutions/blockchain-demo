
"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";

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
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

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

    if (!["buyer", "manufacturer"].includes(form.role)) {
      setError("Choose Buyer or Manufacturer.");
      return;
    }
    if (!form.phone_number.trim()) {
      setError("Phone number is required.");
      return;
    }
    const phone = form.phone_number.trim();
    const digits = phone.replace(/\D/g, "");
    if (!/^\+?[0-9().\-\s]+$/.test(phone) || digits.length < 7 || digits.length > 15) {
      setError("Enter a valid phone number containing 7 to 15 digits.");
      return;
    }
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

      const registeredUser = await registerUser(details);

      if (normalizeRole(registeredUser.role) !== normalizeRole(details.role)) {
        throw new Error("The registered account role did not match your selection.");
      }

      const session = await loginUser({
        username: details.username,
        password: details.password,
      });
      const user = saveAuthSession(session);

      setMessage("Account created successfully.");
      router.replace(user.role === "manufacturer" ? "/manufacturer" : "/buyer");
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
    <section className="container-page grid min-h-[65vh] place-items-center py-6 sm:py-8">

      {/* Toast notification */}
      <AdminToast
        message={error || message}
        type={error ? "error" : "success"}
        onDismiss={() => {
          setError("");
          setMessage("");
        }}
      />

      <form
        method="post"
        onSubmit={submit}
        className="card grid w-full max-w-2xl grid-cols-1 gap-x-5 gap-y-3 p-5 sm:grid-cols-2 sm:p-6"
      >

        {/* Heading */}
        <p className="col-span-full font-bold uppercase tracking-widest text-blue-700">
          Join ProofMesh
        </p>

        <h1 className="col-span-full text-2xl font-black">
          Create Account
        </h1>

        {/* Account Role */}
        <label className="col-span-full block text-sm font-bold">
          Account Role<span className="required-indicator" aria-hidden="true">*</span>

          <select
            name="role"
            className="field mt-2"
            value={form.role}
            onChange={handleChange}
          >
            <option value="buyer">
              Buyer
            </option>
            <option value="manufacturer">
              Manufacturer / Admin
            </option>
          </select>
        </label>
        {form.role === "manufacturer" && (
          <p className="col-span-full text-xs text-gray-600">
            Manufacturer accounts can manage their own company&apos;s products
            and batches. Platform owner access is assigned separately.
          </p>
        )}

        {/* Demo mode information */}
        {DEMO_MODE && (
          <p className="col-span-full rounded-lg bg-blue-50 p-3 text-xs text-blue-900">
            Demo mode is enabled. Accounts and passwords are stored locally
            in this browser.
          </p>
        )}

        {/* Username */}
        <label className="block text-sm font-bold">
          Username<span className="required-indicator" aria-hidden="true">*</span>

          <input
            required
            minLength={3}
            name="username"
            autoComplete="username"
            className="field mt-2"
            placeholder="Enter username"
            value={form.username}
            onChange={handleChange}
          />
        </label>

        {/* Email */}
        <label className="block text-sm font-bold">
          Email Address<span className="required-indicator" aria-hidden="true">*</span>

          <input
            required
            type="email"
            name="email"
            autoComplete="email"
            className="field mt-2"
            placeholder="Enter email address"
            value={form.email}
            onChange={handleChange}
          />
        </label>

        <label className="block text-sm font-bold">
          Phone Number<span className="required-indicator" aria-hidden="true">*</span>
          <input
            required
            name="phone_number"
            type="tel"
            autoComplete="tel"
            className="field mt-2"
            maxLength={20}
            placeholder="For example, +1 555 123 4567"
            value={form.phone_number}
            onChange={handleChange}
          />
        </label>

        <label className="block text-sm font-bold">
          Company Name<span className="required-indicator" aria-hidden="true">*</span>
          <input
            required
            name="company_name"
            autoComplete="organization"
            className="field mt-2"
            placeholder={
              form.role === "manufacturer"
                ? "For example: Kerala Steel Ltd"
                : "For example: ABC Builders"
            }
            value={form.company_name}
            onChange={handleChange}
          />
        </label>

        {/* Password */}
        <div className="min-w-0">
          <label className="block text-sm font-bold" htmlFor="register-password">
            Password<span className="required-indicator" aria-hidden="true">*</span>
          </label>
          <div className="relative mt-2">
            <input
              id="register-password"
              required
              type={showPassword ? "text" : "password"}
              name="password"
              minLength={8}
              autoComplete="new-password"
              className="field pr-11"
              placeholder="Minimum 8 characters"
              value={form.password}
              onChange={handleChange}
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

        {/* Confirm Password */}
        <div className="min-w-0">
          <label className="block text-sm font-bold" htmlFor="register-confirm-password">
            Confirm Password<span className="required-indicator" aria-hidden="true">*</span>
          </label>
          <div className="relative mt-2">
            <input
              id="register-confirm-password"
              required
              type={showConfirmPassword ? "text" : "password"}
              name="confirmPassword"
              minLength={8}
              autoComplete="new-password"
              className="field pr-11"
              placeholder="Re-enter password"
              value={form.confirmPassword}
              onChange={handleChange}
            />
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setShowConfirmPassword((visible) => !visible)}
              aria-label={showConfirmPassword ? "Hide password" : "Show password"}
              aria-pressed={showConfirmPassword}
              className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>

        {/* Selected Role */}
        <div className="col-span-full rounded-lg bg-gray-50 p-3">
          <p className="text-sm text-gray-600">
            Account role
          </p>

          <p className="mt-1 font-bold text-blue-800">
            {form.role === "manufacturer" ? "Manufacturer" : "Buyer"}
          </p>
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={busy}
          className="btn-primary col-span-full w-full disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy
            ? "Creating account..."
            : "Create Account"}
        </button>

        {/* Login */}
        <p className="muted col-span-full text-center text-sm">
          Already registered?{" "}

          <Link
            href="/login"
            className="font-bold text-blue-800"
          >
            Login
          </Link>
        </p>

      </form>
    </section>
  );
}
