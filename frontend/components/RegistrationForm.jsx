
"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

import AdminToast from "../app/admin/components/AdminToast";

import {
  loginUser,
  registerDemoAdmin,
  registerUser,
  saveAuthSession,
} from "../services/authService";

import { DEMO_MODE } from "../services/dataMode";

export default function RegistrationForm({ mode = "buyer" }) {
  const router = useRouter();
  const isAdminSetupRequested = mode === "admin";

  const [form, setForm] = useState({
    username: "",
    email: "",
    password: "",
    confirmPassword: "",
    role: mode === "admin" ? "admin" : "buyer",
    company_name: "",
  });

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Explicit environment flag
  const demoAdminFlag =
    process.env.NEXT_PUBLIC_ENABLE_DEMO_ADMIN_SETUP === "true";

  const isLocalhost =
    typeof window !== "undefined" &&
    ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
  const isDemoAdminEnabled =
    isAdminSetupRequested && isLocalhost && demoAdminFlag && DEMO_MODE;

  const isAdminAccount = form.role === "admin";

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

    // Keep the separate Demo Admin setup route restricted to local development.
    if (isAdminSetupRequested && !isDemoAdminEnabled) {
      setError(
        "Demo Admin setup is only available on localhost when explicitly enabled."
      );
      return;
    }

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

    if (!["admin", "buyer"].includes(form.role)) {
      setError("Choose either the Admin or Buyer role.");
      return;
    }

    setBusy(true);

    try {
      const details = {
        username: form.username.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
        company_name: isAdminAccount
          ? form.company_name.trim()
          : "",
      };

      let registeredUser;
      if (isAdminSetupRequested) {
        registeredUser = await registerDemoAdmin(details);
      } else {
        registeredUser = await registerUser(details);
      }

      if (registeredUser.role !== details.role) {
        throw new Error("The registered account role did not match your selection.");
      }

      const session = await loginUser({
        username: details.username,
        password: details.password,
      });
      const user = saveAuthSession(session);

      setMessage("Account created successfully.");
      router.replace(user.role === "admin" ? "/admin" : "/buyer");
    } catch (requestError) {
      setError(
        requestError.message ||
        "Registration failed. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  // Restrict separate Admin setup page
  if (isAdminSetupRequested && !isDemoAdminEnabled) {
    return (
      <section className="container-page grid min-h-[65vh] place-items-center py-12">
        <div className="card w-full max-w-md p-7">
          <h1 className="text-2xl font-black">
            Demo Admin Setup Unavailable
          </h1>

          <p className="muted mt-3 text-sm">
            Demo Admin setup is only available on localhost
            when explicitly enabled.
          </p>

          <Link
            href="/login"
            className="btn-primary mt-6 block text-center"
          >
            Back to Login
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="container-page grid min-h-[65vh] place-items-center py-12">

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
        className="card w-full max-w-md p-7"
      >

        {/* Heading */}
        <p className="font-bold uppercase tracking-widest text-blue-700">
          Join ProofMesh
        </p>

        <h1 className="mt-2 text-3xl font-black">
          Create Account
        </h1>

        {/* Account Role */}
        <label className="mt-5 block text-sm font-bold">
          Account Role

          <select
            name="role"
            className="field mt-2"
            value={form.role}
            disabled={isAdminSetupRequested}
            onChange={handleChange}
          >
            <option value="buyer">
              Buyer
            </option>
            <option value="admin">
              Admin (Manufacturer)
            </option>
          </select>
        </label>

        {/* Separate demo setup information */}
        {isAdminSetupRequested && isAdminAccount && (
          <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3">
            <p className="text-sm font-bold text-blue-900">
              Local Demo Admin Setup
            </p>

            <p className="mt-1 text-xs text-blue-800">
              This creates a local demo account, not a
              production Admin account.
            </p>
          </div>
        )}

        {/* Demo mode information */}
        {DEMO_MODE && !isAdminSetupRequested && (
          <p className="mt-3 rounded-lg bg-blue-50 p-3 text-xs text-blue-900">
            Demo mode is enabled. Accounts and passwords are stored locally
            in this browser.
          </p>
        )}

        {/* Username */}
        <label className="mt-5 block text-sm font-bold">
          Username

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
        <label className="mt-4 block text-sm font-bold">
          Email Address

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

        {/* Password */}
        <label className="mt-4 block text-sm font-bold">
          Password

          <input
            required
            type="password"
            name="password"
            minLength={8}
            autoComplete="new-password"
            className="field mt-2"
            placeholder="Minimum 8 characters"
            value={form.password}
            onChange={handleChange}
          />
        </label>

        {/* Confirm Password */}
        <label className="mt-4 block text-sm font-bold">
          Confirm Password

          <input
            required
            type="password"
            name="confirmPassword"
            minLength={8}
            autoComplete="new-password"
            className="field mt-2"
            placeholder="Re-enter password"
            value={form.confirmPassword}
            onChange={handleChange}
          />
        </label>

        {/* Optional company name for the separate demo setup flow */}
        {isAdminSetupRequested && isAdminAccount && (
          <label className="mt-4 block text-sm font-bold">
            Company Name

            <input
              name="company_name"
              autoComplete="organization"
              className="field mt-2"
              placeholder="Enter company name"
              value={form.company_name}
              onChange={handleChange}
            />
          </label>
        )}

        {/* Selected Role */}
        <div className="mt-4 rounded-lg bg-gray-50 p-3">
          <p className="text-sm text-gray-600">
            Account role
          </p>

          <p className="mt-1 font-bold text-blue-800">
            {isAdminAccount
              ? "Admin (Manufacturer)"
              : "Buyer"}
          </p>
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={busy}
          className="btn-primary mt-6 w-full disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy
            ? "Creating account..."
            : "Create Account"}
        </button>

        {/* Login */}
        <p className="muted mt-5 text-center text-sm">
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
