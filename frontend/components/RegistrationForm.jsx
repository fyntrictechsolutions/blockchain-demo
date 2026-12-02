
"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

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
          <p className="mt-2 text-xs text-gray-600">
            Manufacturer accounts can manage their own company&apos;s products
            and batches. Platform owner access is assigned separately.
          </p>
        )}

        {/* Demo mode information */}
        {DEMO_MODE && (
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

        <label className="mt-4 block text-sm font-bold">
          Phone Number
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

        <label className="mt-4 block text-sm font-bold">
          Company Name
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

        {/* Selected Role */}
        <div className="mt-4 rounded-lg bg-gray-50 p-3">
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
