"use client";

import { useEffect, useState } from "react";
import { AdminNotice, AdminPageHeader } from "../components/AdminOrders";
import { DEMO_MODE } from "../../../services/dataMode";
import { getDemoUsers } from "../../../services/demoDataService";
import useDemoDataVersion from "../../../services/useDemoDataVersion";

export default function AdminUsersPage() {
  const [users, setUsers] = useState([]);
  const [loadError, setLoadError] = useState("");
  const dataVersion = useDemoDataVersion();

  useEffect(() => {
    if (!DEMO_MODE) return undefined;
    let active = true;
    Promise.resolve()
      .then(() => getDemoUsers())
      .then((records) => {
        if (active) {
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
  }, [dataVersion]);

  return (
    <>
      <AdminPageHeader
        title="Users"
        description="View account identity, company, role, and account status."
      />
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-bold text-gray-900">User Directory</h2>
        <div className="mt-4">
          <AdminNotice
            message={
              loadError ||
                (DEMO_MODE
                  ? "These are locally registered demo accounts, not backend users. Password data is never displayed."
                  : "The Django backend does not currently expose a user-directory API. No sample user records are displayed.")
            }
            type="warning"
          />
        </div>
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="p-3">Name</th>
                <th className="p-3">Email</th>
                <th className="p-3">Company</th>
                <th className="p-3">Role</th>
                <th className="p-3">Account Status</th>
              </tr>
            </thead>
            <tbody>
              {DEMO_MODE && users.length ? (
                users.map((user) => (
                  <tr key={user.id} className="border-t">
                    <td className="p-3">{user.name || user.username || "—"}</td>
                    <td className="p-3">{user.email || "—"}</td>
                    <td className="p-3">{user.company_name || "—"}</td>
                    <td className="p-3 capitalize">{user.role || "—"}</td>
                    <td className="p-3 capitalize">
                      {user.account_status || "active"}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="5" className="p-6 text-center text-gray-500">
                    {DEMO_MODE
                      ? "No local demo accounts are available yet."
                      : "User accounts will appear when a protected directory endpoint is implemented."}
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
