
"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Blocks,
  ChevronRight,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  QrCode,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  UserRound,
} from "lucide-react";

import { logoutUser } from "../../services/authService";
import useAuth from "../../services/useAuth";
import { useCart } from "../../context/CartContext";

const menuGroups = [
  {
    title: "Workspace",
    items: [
      { name: "Dashboard", href: "/buyer", icon: LayoutDashboard },
      { name: "Shop Steel", href: "/shop", icon: ShoppingBag },
      { name: "My Orders", href: "/orders", icon: Package },
      { name: "My Cart", href: "/cart", icon: ShoppingCart },
      { name: "Profile", href: "/profile", icon: UserRound },
    ],
  },
  {
    title: "Blockchain",
    items: [
      { name: "Find Steel", href: "/shop", icon: Search },
      { name: "Verify Passport", href: "/passport", icon: ShieldCheck },
      { name: "Scan QR", href: "/scan-qr", icon: QrCode },
    ],
  },
];

function getSectionTitle(pathname) {
  if (pathname === "/buyer" || pathname.startsWith("/buyer/"))
    return "Buyer Dashboard";

  if (pathname === "/shop" || pathname.startsWith("/shop/"))
    return "Shop Steel";

  if (pathname === "/orders" || pathname.startsWith("/orders/"))
    return "My Orders";

  if (pathname === "/cart" || pathname.startsWith("/cart/"))
    return "My Cart";

  if (pathname === "/profile" || pathname.startsWith("/profile/"))
    return "Profile";

  if (pathname === "/passport") return "Verify Passport";

  if (pathname.startsWith("/passport/"))
    return "Steel Passport";

  if (pathname === "/scan-qr") return "Scan QR";

  return "Buyer Workspace";
}

export default function BuyerLayout({ children }) {
  const pathname = usePathname();
  const router = useRouter();

  const { user, isAuthenticated, role } = useAuth();

  // Get cart information from CartContext
  const { cartItems, cartLoaded } = useCart();

  // Calculate total quantity in cart
  const cartCount = cartItems.reduce(
    (sum, item) => sum + Number(item.quantity || 0),
    0
  );

  const [sidebarOpen, setSidebarOpen] = useState(false);

  const buyerName =
    [user?.first_name, user?.last_name].filter(Boolean).join(" ") ||
    user?.name ||
    user?.username ||
    "Buyer";

  async function handleLogout() {
    try {
      await logoutUser();
    } finally {
      router.push("/login");
    }
  }

  if (!isAuthenticated || role !== "buyer") return children;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close sidebar"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
        />
      )}

      
      {/* Sidebar - No scrolling */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col overflow-hidden border-r border-slate-200 bg-white transition-transform duration-300 lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Logo */}
        <div className="flex h-16 shrink-0 items-center border-b border-slate-100 px-5">
          <Link
            href="/buyer"
            onClick={() => setSidebarOpen(false)}
            className="flex items-center gap-3"
          >
            <div className="rounded-xl bg-blue-600 p-2.5 text-white">
              <Blocks size={21} />
            </div>

            <div>
              <h1 className="text-lg font-bold tracking-tight">
                ProofMesh
              </h1>
              <p className="text-xs text-slate-500">
                Steel Passport
              </p>
            </div>
          </Link>
        </div>

        {/* Navigation - Fixed, no scrollbar */}
        <div className="flex-1 px-3 py-3">
          {menuGroups.map(({ title, items }, groupIndex) => (
            <section
              key={title}
              className={groupIndex ? "mt-4" : ""}
            >
              <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {title}
              </p>

              <nav className="space-y-0.5">
                {items.map(({ name, href, icon: Icon }) => {
                  const active =
                    pathname === href ||
                    pathname.startsWith(`${href}/`);

                  return (
                    <Link
                      key={`${title}-${name}`}
                      href={href}
                      onClick={() => setSidebarOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-9 items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition ${
                        active
                          ? "bg-blue-50 font-semibold text-blue-700"
                          : "text-slate-600 hover:bg-slate-50 hover:text-blue-600"
                      }`}
                    >
                      <Icon size={17} className="shrink-0" />

                      <span className="flex-1">
                        {name}
                      </span>

                      {active && (
                        <ChevronRight
                          size={14}
                          className="shrink-0"
                        />
                      )}
                    </Link>
                  );
                })}
              </nav>
            </section>
          ))}
        </div>

        {/* Sidebar footer */}
        <div className="shrink-0 border-t border-slate-100 px-3 py-3">
          <Link
            href="/"
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] text-slate-600 hover:bg-slate-50"
          >
            <ExternalLink size={17} />
            Visit Website
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium text-red-600 hover:bg-red-50"
          >
            <LogOut size={17} />
            Logout
          </button>
        </div>
      </aside>


      {/* Main content */}
      <div className="min-h-screen lg:pl-64">

        {/* Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6">

          <div className="flex min-w-0 items-center gap-3">

            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 hover:bg-slate-100 lg:hidden"
              aria-label="Open sidebar"
              aria-expanded={sidebarOpen}
            >
              <Menu size={22} />
            </button>

            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold text-slate-800">
                {getSectionTitle(pathname)}
              </h2>

              <p className="hidden text-xs text-slate-500 sm:block">
                Manage your steel purchases and verification
              </p>
            </div>
          </div>

          {/* Header right section */}
          <div className="flex shrink-0 items-center gap-3">

            {/* Cart icon with live quantity badge */}
            <Link
              href="/cart"
              aria-label={`Open cart, ${cartCount} items`}
              className="relative rounded-xl border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-50"
            >
              <ShoppingCart size={20} />

              {cartLoaded && cartCount > 0 && (
                <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-xs font-bold text-white">
                  {cartCount > 99 ? "99+" : cartCount}
                </span>
              )}
            </Link>

            {/* Buyer information */}
            <div className="flex items-center gap-2 border-l border-slate-200 pl-3">

              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700">
                {buyerName.slice(0, 1).toUpperCase()}
              </div>

              <div className="hidden sm:block">
                <p className="max-w-40 truncate text-sm font-semibold">
                  {buyerName}
                </p>

                <p className="text-xs text-slate-500">
                  Buyer
                </p>
              </div>
            </div>

            {/* Change password */}
                  <Link
  href="/change-password"
  className="inline-flex w-fit items-center justify-center rounded-lg bg-blue-200 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
>
  Change password
</Link>

          </div>
        </header>

        {/* Page content */}
        {children}

      </div>
    </div>
  );
}
