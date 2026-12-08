
import AdminSidebar from "./components/AdminSidebar";
import { AdminOrdersProvider } from "./components/AdminOrders";
import RoleRouteGuard from "../../components/RoleRouteGuard";

export default function AdminLayout({ children }) {
  return (
    <RoleRouteGuard allowedRoles={["manufacturer"]}>
      <AdminOrdersProvider>
        <AdminSidebar />

        <main className="min-h-screen bg-gray-50 pt-16 lg:ml-64">
          <div className="mx-auto w-full max-w-[1600px] p-4 sm:p-5 lg:p-5">
            {children}
          </div>
        </main>
      </AdminOrdersProvider>
    </RoleRouteGuard>
  );
}
