"use client";

import { useEffect, useState } from "react";
import { AdminNotice, AdminPageHeader } from "../components/AdminOrders";
import RoleRouteGuard from "../../../components/RoleRouteGuard";
import { getAccessToken } from "../../../services/authService";
import {
  getUserDirectory,
  updateUserStatus,
} from "../../../services/userService";

function UserDirectoryContent() {
  const [users, setUsers] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [updatingUser, setUpdatingUser] = useState("");

  useEffect(() => {
    let active = true;
    getUserDirectory(getAccessToken())
      .then((records) => {
        if (active) {
          if (!Array.isArray(records)) {
            throw new Error("The user directory API returned an unsupported response.");
          }
          setUsers(records);
          setLoadError("");
        }
      })
      .catch((error) => {
        if (active) setLoadError(error.message);
      });
    return () => {
      active = false;
    };
  }, []);

  async function toggleUserStatus(user) {
    const userId = String(user.id);
    setUpdatingUser(userId);
    setActionError("");
    try {
      const updated = await updateUserStatus(
        user.id,
        !user.is_active,
        getAccessToken(),
      );
      setUsers((current) =>
        current.map((item) =>
          String(item.id) === userId ? { ...item, ...updated } : item,
        ),
      );
    } catch (error) {
      setActionError(error.message);
    } finally {
      setUpdatingUser("");
    }
  }

  return (
    <>
      <AdminPageHeader
      title="User Management"
      description="Review registered accounts. Roles and privileges are not editable here."
      />
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-bold text-gray-900">User Directory</h2>
        <div className="mt-4">
          <AdminNotice
          message={loadError || "This owner-only directory is read-only; account roles cannot be changed here."}
          type={loadError ? "error" : "info"}
          />
        </div>
        {actionError && (
          <div className="mt-3">
            <AdminNotice message={actionError} type="error" />
          </div>
        )}
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="p-3">Name</th>
                <th className="p-3">Email</th>
                <th className="p-3">Company</th>
                <th className="p-3">Role</th>
                <th className="p-3">Account Status</th>
                <th className="p-3">Action</th>
              </tr>
            </thead>
            <tbody>
              {users.length ? (
                users.map((user) => (
                  <tr key={user.id} className="border-t">
                    <td className="p-3">{user.name || user.username || "—"}</td>
                    <td className="p-3">{user.email || "—"}</td>
                    <td className="p-3">{user.company_name || "—"}</td>
                    <td className="p-3">{user.role || "—"}</td>
                    <td className="p-3">{user.is_active ? "Active" : "Inactive"}</td>
                    <td className="p-3">
                      {user.can_manage ? (
                        <button
                          type="button"
                          onClick={() => toggleUserStatus(user)}
                          disabled={updatingUser === String(user.id)}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50"
                        >
                          {updatingUser === String(user.id)
                            ? "Saving..."
                            : user.is_active
                              ? "Deactivate"
                              : "Activate"}
                        </button>
                      ) : (
                        <span className="text-xs text-slate-500">Protected account</span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="6" className="p-6 text-center text-gray-500">
                    {loadError ? "No user records could be loaded." : "No user accounts are available."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

export default function ManufacturerUsersPage() {
  return (
    <RoleRouteGuard allowedRoles={["manufacturer"]} requireOwner>
      <UserDirectoryContent />
    </RoleRouteGuard>
  );
}
