
"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import useAuth from "../services/useAuth";
import { normalizeRole } from "../services/authService";

export default function RoleRouteGuard({
  allowedRoles = [],
  requireOwner = false,
  children,
}) {
  const {
    ready,
    isAuthenticated,
    role,
    user,
  } = useAuth();

  const router = useRouter();

  const normalizedRole = normalizeRole(role);

  const normalizedAllowedRoles = allowedRoles.map((item) =>
    normalizeRole(item)
  );

  const authorized =
    ready &&
    isAuthenticated &&
    normalizedAllowedRoles.includes(normalizedRole) &&
    (!requireOwner || user?.is_owner === true);

  useEffect(() => {
    if (!ready) return;

    // User is not logged in
    if (!isAuthenticated) {
      router.replace("/login");
      return;
    }

    // Manufacturer cannot access buyer-only routes
    if (
      normalizedRole === "manufacturer" &&
      !normalizedAllowedRoles.includes("manufacturer")
    ) {
      router.replace("/admin");
      return;
    }

    // Buyer cannot access manufacturer-only routes
    if (
      normalizedRole === "buyer" &&
      !normalizedAllowedRoles.includes("buyer")
    ) {
      router.replace("/buyer");
      return;
    }

    // Unknown role or owner permission failure
    if (!authorized) {
      router.replace("/login");
    }
  }, [
    ready,
    isAuthenticated,
    normalizedRole,
    normalizedAllowedRoles.join(","),
    authorized,
    router,
  ]);

  if (!ready || !authorized) {
    return (
      <div className="grid min-h-screen place-items-center bg-gray-50">
        <p className="text-sm text-gray-600">
          Checking account access...
        </p>
      </div>
    );
  }

  return children;
}
