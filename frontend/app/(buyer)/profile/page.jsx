"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import RoleRouteGuard from "../../../components/RoleRouteGuard";
import { getAccessToken } from "../../../services/authService";
import { getMyProfile } from "../../../services/userService";

function BuyerProfileContent() {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getMyProfile(getAccessToken())
      .then((data) => {
        if (active) setProfile(data);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="container-page py-12">
      <h1 className="section-title">My profile</h1>
      <p className="muted mt-2">Your account details from ProofMesh Mart.</p>
      {error && (
        <p role="alert" className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-800">
          Unable to load your profile: {error}
        </p>
      )}
      {!profile && !error ? (
        <p className="mt-6">Loading profile...</p>
      ) : profile ? (
        <dl className="card mt-6 grid gap-5 p-6 sm:grid-cols-2">
          {[
            ["Username", profile.username],
            ["Email", profile.email],
            ["Company", profile.company_name],
            ["Role", profile.role],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-slate-500">{label}</dt>
              <dd className="mt-1 font-semibold">{value || "—"}</dd>
            </div>
          ))}
        <Link
  href="/change-password"
  className="inline-flex w-fit items-center justify-center rounded-lg bg-blue-200 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
>
  Change password
</Link>
        </dl>
      ) : null}
    </section>
  );
}

export default function BuyerProfilePage() {
  return (
    <RoleRouteGuard allowedRoles={["buyer"]}>
      <BuyerProfileContent />
    </RoleRouteGuard>
  );
}
