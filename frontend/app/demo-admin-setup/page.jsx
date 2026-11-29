"use client";

import { useSyncExternalStore } from "react";
import RegistrationForm from "../../components/RegistrationForm";
import { DEMO_ADMIN_SETUP_ENABLED } from "../../services/dataMode";

function subscribeToHost() {
  return () => {};
}

function isLocalhost() {
  return (
    typeof window !== "undefined" &&
    ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname)
  );
}

export default function DemoAdminSetupPage() {
  const localhost = useSyncExternalStore(subscribeToHost, isLocalhost, () => null);

  if (localhost === null) {
    return (
      <section className="container-page grid min-h-[65vh] place-items-center py-12">
        <p role="status" className="muted">
          Checking local demo setup...
        </p>
      </section>
    );
  }

  if (!DEMO_ADMIN_SETUP_ENABLED || !localhost) {
    return (
      <section className="container-page grid min-h-[65vh] place-items-center py-12">
        <p role="alert" className="card max-w-md p-6 text-sm text-slate-700">
          Demo Admin setup is disabled or this is not a localhost session.
        </p>
      </section>
    );
  }

  return <RegistrationForm mode="admin" />;
}
