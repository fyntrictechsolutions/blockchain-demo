"use client";

import Link from "next/link";
import { useState } from "react";
import { requestPasswordReset } from "../../services/authService";
import { DEMO_MODE } from "../../services/dataMode";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    setResetToken("");
    try {
      const result = await requestPasswordReset(email.trim());
      setMessage(
        result?.message || "If the account exists, reset instructions are available.",
      );
      setResetToken(result.resetToken || "");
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
        <h1 className="mt-2 text-3xl font-black">Forgot password</h1>
        <p className="muted mt-2 text-sm">
          Enter the email address associated with your account.
        </p>
        {DEMO_MODE && (
          <p className="mt-4 rounded-lg bg-blue-50 p-3 text-xs text-blue-900">
            Local account recovery does not send email.
          </p>
        )}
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
          Email address<span className="required-indicator" aria-hidden="true">*</span>
          <input
            required
            type="email"
            autoComplete="email"
            className="field mt-2"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <button disabled={busy} className="btn-primary mt-6 w-full">
          {busy ? "Preparing..." : "Continue"}
        </button>
        {resetToken && (
          <Link
            className="mt-4 block text-center text-sm font-bold text-blue-800"
            href={`/reset-password?email=${encodeURIComponent(email.trim())}&token=${encodeURIComponent(resetToken)}`}
          >
            Continue to reset password
          </Link>
        )}
        <Link className="mt-5 block text-center text-sm font-bold text-blue-800" href="/login">
          Back to login
        </Link>
      </form>
    </section>
  );
}
