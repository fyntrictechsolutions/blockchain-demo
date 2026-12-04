"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { logoutUser } from "../../../services/authService";
import useAuth from "../../../services/useAuth";
import {
  Blocks,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Users,
  X,
  Layers,
} from "lucide-react";

const menuItems = [
  { name: "Dashboard", href: "/manufacturer", icon: LayoutDashboard },
  { name: "Products", href: "/manufacturer/products", icon: Package },
  { name: "Registered Batches", href: "/manufacturer/batches", icon: Layers },
  { name: "Orders", href: "/manufacturer/orders", icon: ShoppingBag },
  {
    name: "Tamper Simulation",
    href: "/manufacturer/tamper",
    icon: ShieldAlert,
    ownerOnly: true,
  },
  { name: "Blockchain Logs", href: "/manufacturer/blockchain-logs", icon: Blocks },
  {
    name: "Users",
    href: "/manufacturer/users",
    icon: Users,
    ownerOnly: true,
  },
  { name: "Settings", href: "/manufacturer/settings", icon: Settings },
];

export default function AdminSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, role } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const name =
    [user?.first_name, user?.last_name].filter(Boolean).join(" ") ||
    user?.name ||
    user?.full_name ||
    user?.username ||
    "Account";
  const initials = name.slice(0, 1).toUpperCase();

  const handleLogout = async () => {
    try {
      await logoutUser();
    } finally {
      router.push("/login");
    }
  };

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-50 flex h-16 items-center justify-between border-b border-gray-200 bg-white px-3 sm:px-5 lg:left-64">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setSidebarOpen((open) => !open)}
            className="shrink-0 rounded-lg p-2 hover:bg-gray-100 lg:hidden"
            aria-label={sidebarOpen ? "Close sidebar" : "Open sidebar"}
            aria-expanded={sidebarOpen}
            aria-controls="manufacturer-navigation"
          >
            {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <span className="truncate text-sm font-bold text-gray-900 sm:text-base">
            Manufacturer
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-4">
          <div className="flex min-w-0 items-center gap-2">
            <div
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-700"
            >
              {initials}
            </div>
            <div className="min-w-0">
              <p className="max-w-24 truncate text-xs font-semibold text-gray-800 sm:max-w-40 sm:text-sm">
                {name}
              </p>
              <p className="hidden text-xs capitalize text-gray-500 sm:block">
                {role.replace(/_/g, " ") || "Account"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-red-600 hover:bg-red-50 sm:px-3"
            aria-label="Logout"
          >
            <LogOut size={18} />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close sidebar"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-x-0 bottom-0 top-16 z-30 bg-black/40 lg:hidden"
        />
      )}

      <aside
        className={`fixed bottom-0 left-0 top-16 z-40 flex w-64 flex-col border-r border-gray-200 bg-white transition-transform duration-300 lg:top-0 lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 shrink-0 items-center gap-3 border-b px-5">
          <div className="rounded-lg bg-blue-600 p-2 text-white">
            <Blocks size={20} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-gray-900">PROOFMESH</h2>
            <p className="text-[10px] text-gray-500">MANUFACTURER PANEL</p>
        
          </div>
        </div>

        <div className="px-5 py-3">
          <p className="text-[10px] font-semibold tracking-wider text-gray-400">
            MANUFACTURER MENU
          </p>
        </div>

        <nav
          id="manufacturer-navigation"
          aria-label="Manufacturer navigation"
          className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 pb-3 lg:overflow-y-visible"
        >
          {menuItems
            .filter(({ ownerOnly }) => !ownerOnly || user?.is_owner === true)
            .map(({ name, href, icon: Icon }) => {
            const active =
              pathname === href ||
              (href !== "/manufacturer" && pathname.startsWith(`${href}/`));
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setSidebarOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-blue-50 text-blue-700"
                    : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                }`}
              >
                <Icon size={18} className="shrink-0" />
                <span>{name}</span>
                {active && (
                  <ChevronRight size={15} className="ml-auto shrink-0" />
                )}
              </Link>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
