
"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import useAuth from "../services/useAuth";

export default function RoleRouteGuard({ allowedRoles, children }) {
  const { ready, isAuthenticated, role } = useAuth();
  const router = useRouter();

  const authorized =
    isAuthenticated && allowedRoles.includes(role);

  useEffect(() => {
    if (!ready) return;

    if (!isAuthenticated) {
      router.replace("/login");
      return;
    }

    if (!authorized) {
      router.replace(role === "admin" ? "/admin" : "/buyer");
    }
  }, [ready, isAuthenticated, authorized, role, router]);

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
