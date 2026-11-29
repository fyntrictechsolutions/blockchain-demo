
"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { getOrders } from "../../services/orderService";
import { getProducts } from "../../services/productService";
import { DEMO_MODE } from "../../services/dataMode";
import useDemoDataVersion from "../../services/useDemoDataVersion";
import RoleRouteGuard from "../../components/RoleRouteGuard";
import { getAccessToken, logoutUser } from "../../services/authService";
import useAuth from "../../services/useAuth";
import {
  LayoutDashboard,
  ShoppingBag,
  Package,
  ShoppingCart,
  ShieldCheck,
  QrCode,
  Search,
  ArrowRight,
  CheckCircle2,
  Truck,
  LogOut,
  Menu,
  X,
  ChevronRight,
  Boxes,
  ExternalLink,
} from "lucide-react";

const quickLinks = [
  {
    title: "Shop Steel",
    description: "Browse available steel products",
    icon: ShoppingBag,
    href: "/shop",
    color: "bg-blue-50 text-blue-600",
  },
  {
    title: "My Orders",
    description: "Track your steel purchases",
    icon: Package,
    href: "/orders",
    color: "bg-purple-50 text-purple-600",
  },
  {
    title: "My Cart",
    description: "Review selected products",
    icon: ShoppingCart,
    href: "/cart",
    color: "bg-orange-50 text-orange-600",
  },
  {
    title: "Steel Passport",
    description: "View the public batch passport",
    icon: ShieldCheck,
    href: "/passport",
    color: "bg-emerald-50 text-emerald-600",
  },
];

function BuyerDashboardContent() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [batchCode, setBatchCode] = useState("");
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [loadError, setLoadError] = useState("");
  const router = useRouter();
  const dataVersion = useDemoDataVersion();
  const { user } = useAuth();

  useEffect(() => {
    let active = true;
    const token = getAccessToken();
    Promise.all([
      getOrders(token),
      getProducts(),
    ])
      .then(([orderData, productData]) => {
        if (!active) return;
        setOrders(Array.isArray(orderData) ? orderData : orderData.results || []);
        setProducts(productData);
        setLoadError("");
      })
      .catch((error) => {
        if (active) setLoadError(error.message);
      });

    return () => {
      active = false;
    };
  }, [dataVersion]);

  const recentOrders = useMemo(
    () =>
      orders.slice(0, 5).map((order) => {
        const items = order.items || order.order_items || [];
        const firstItem = items[0] || {};
        const batch =
          order.batch_code ||
          order.batch?.batch_code ||
          order.batch?.batchCode ||
          firstItem.batch_code ||
          "";
        const orderDate = order.created_at || order.createdAt;

        return {
          id: order.orderId || order.order_id || order.id || order._id || "—",
          product:
            firstItem.productName ||
            firstItem.product_name ||
            firstItem.product?.name ||
            order.product_name ||
            "Steel product",
          grade:
            firstItem.steelGrade ||
            firstItem.steel_grade ||
            firstItem.grade ||
            "Grade not provided",
          quantity: items.length
            ? `${items.reduce(
                (sum, item) => sum + Number(item.quantity || 0),
                0,
              )} Tonnes`
            : `${order.quantity || "—"} Tonnes`,
          batch,
          status: String(order.status || "placed")
            .replace(/_/g, " ")
            .replace(/\b\w/g, (letter) => letter.toUpperCase()),
          date: orderDate ? new Date(orderDate).toLocaleDateString() : "—",
        };
      }),
    [orders],
  );

  const batchCount = products.reduce(
    (count, product) => count + (product.batches?.length || 0),
    0,
  );
  const activeOrders = orders.filter(
    (order) =>
      !["delivered", "delivered_demo", "cancelled", "canceled"].includes(
        String(order.status || "").toLowerCase(),
      ),
  ).length;

  const handleSearch = (e) => {
    e.preventDefault();

    const code = batchCode.trim();

    if (!code) return;

    router.push(`/passport/${encodeURIComponent(code)}`);
  };

  const handleLogout = async () => {
    try {
      await logoutUser();
    } finally {
      router.push("/login");
    }
  };
  const buyerName =
    [user?.first_name, user?.last_name].filter(Boolean).join(" ") ||
    user?.name ||
    user?.username ||
    "Buyer";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">

      {/* Mobile Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-300 lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-20 items-center justify-between border-b border-slate-100 px-6">
          <Link href="/buyer" className="flex items-center gap-3">
            <div className="rounded-xl bg-blue-600 p-2.5 text-white">
              <Boxes size={23} />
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

          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden"
          >
            <X size={21} />
          </button>
        </div>

        <div className="px-4 py-6">
          <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Workspace
          </p>

          <nav className="space-y-1">
            <Link
              href="/buyer"
              className="flex items-center gap-3 rounded-xl bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-700"
            >
              <LayoutDashboard size={19} />
              Dashboard
            </Link>

            <Link
              href="/shop"
              className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-blue-600"
            >
              <ShoppingBag size={19} />
              Shop Steel
            </Link>

            <Link
              href="/orders"
              className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-blue-600"
            >
              <Package size={19} />
              My Orders
            </Link>

            <Link
              href="/cart"
              className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-blue-600"
            >
              <ShoppingCart size={19} />
              My Cart
            </Link>
          </nav>

          <p className="mb-3 mt-8 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Blockchain
          </p>

          <nav className="space-y-1">
            <Link
              href="/shop"
              className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-blue-600"
            >
              <Search size={19} />
              Find Steel
            </Link>

            <Link
              href="/passport"
              className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-blue-600"
            >
              <ShieldCheck size={19} />
              Verify Passport
            </Link>

            <Link
              href="/passport"
              className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-blue-600"
            >
              <QrCode size={19} />
              Scan QR
            </Link>
          </nav>
        </div>

        <div className="mt-auto border-t border-slate-100 p-4">
          <Link
            href="/"
            className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm text-slate-600 hover:bg-slate-50"
          >
            <ExternalLink size={18} />
            Visit Website
          </Link>

          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-red-600 hover:bg-red-50"
          >
            <LogOut size={18} />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="min-h-screen lg:pl-64">

        {/* Header */}
        <header className="sticky top-0 z-30 flex h-20 items-center justify-between border-b border-slate-200 bg-white/95 px-5 backdrop-blur sm:px-8">

          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 hover:bg-slate-100 lg:hidden"
            >
              <Menu size={22} />
            </button>

            <div>
              <h2 className="text-lg font-bold text-slate-800">
                Buyer Dashboard
              </h2>
              <p className="hidden text-xs text-slate-500 sm:block">
                Manage your steel purchases and verification
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/cart"
              className="relative rounded-xl border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-50"
            >
              <ShoppingCart size={20} />
            </Link>

            <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700">
                B
              </div>
              <div className="hidden sm:block">
                <p className="text-sm font-semibold">{buyerName}</p>
                <p className="text-xs text-slate-500">Buyer</p>
              </div>
            </div>
            <Link
              href="/change-password"
              className="hidden text-xs font-semibold text-blue-700 sm:block"
            >
              Change password
            </Link>
          </div>
        </header>

        <div className="mx-auto max-w-7xl space-y-7 p-5 sm:p-8">
          {loadError && (
            <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
              Unable to load your dashboard data: {loadError}
            </p>
          )}

          {/* Welcome */}
          <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="mb-2 text-sm font-medium text-blue-600">
                BUYER WORKSPACE
              </p>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Welcome back!
              </h1>
              <p className="mt-2 text-sm text-slate-500">
                Manage your steel orders and verify product authenticity.
              </p>
            </div>

            <Link
              href="/shop"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <ShoppingBag size={18} />
              Explore Steel
              <ArrowRight size={17} />
            </Link>
          </section>

          {/* Statistics */}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">

            {[
              {
                title: "Total Orders",
                value: String(orders.length),
                subtitle: DEMO_MODE ? "Saved in this browser" : "Your purchases",
                icon: Package,
                color: "bg-blue-50 text-blue-600",
              },
              {
                title: "Registered Batches",
                value: String(batchCount),
                subtitle: DEMO_MODE
                  ? "Demo only — not blockchain verified"
                  : "Available batch passports",
                icon: ShieldCheck,
                color: "bg-emerald-50 text-emerald-600",
              },
              {
                title: "Active Orders",
                value: String(activeOrders),
                subtitle: "Not yet delivered",
                icon: Truck,
                color: "bg-orange-50 text-orange-600",
              },
              {
                title: "Available Products",
                value: String(products.length),
                subtitle: "In the product catalog",
                icon: Boxes,
                color: "bg-purple-50 text-purple-600",
              },
            ].map((item) => {
              const Icon = item.icon;

              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-slate-500">
                      {item.title}
                    </p>
                    <div className={`rounded-xl p-2.5 ${item.color}`}>
                      <Icon size={21} />
                    </div>
                  </div>

                  <h3 className="mt-4 text-3xl font-bold text-slate-900">
                    {item.value}
                  </h3>

                  <p className="mt-1 text-xs text-slate-500">
                    {item.subtitle}
                  </p>
                </div>
              );
            })}
          </section>

          {/* Blockchain Verification */}
          <section className="overflow-hidden rounded-2xl bg-gradient-to-r from-slate-900 to-blue-900 p-6 text-white sm:p-8">
            <div className="grid gap-6 lg:grid-cols-2 lg:items-center">

              <div>
                <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-blue-100">
                  <ShieldCheck size={15} />
                  {DEMO_MODE ? "DEMO PASSPORT WORKFLOW" : "BLOCKCHAIN PROTECTION"}
                </div>

                <h2 className="text-2xl font-bold sm:text-3xl">
                  Verify Your Steel Passport
                </h2>

                <p className="mt-3 max-w-md text-sm leading-6 text-blue-100">
                  {DEMO_MODE
                    ? "Explore public batch passports using locally stored demo data. Certificate and blockchain verification are unavailable."
                    : "Check whether a steel certificate is authentic. Verify its document fingerprint directly against the blockchain."}
                </p>

                <div className="mt-5 flex flex-wrap gap-3 text-xs text-blue-100">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 size={15} />
                    {DEMO_MODE ? "Local test files only" : "Tamper detection"}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 size={15} />
                    {DEMO_MODE ? "No on-chain verification" : "Public verification"}
                  </span>
                </div>
              </div>

              <form
                onSubmit={handleSearch}
                className="rounded-2xl bg-white p-5 text-slate-800 shadow-xl"
              >
                <h3 className="font-bold">
                  Search by Batch ID
                </h3>

                <p className="mt-1 text-xs text-slate-500">
                  Enter the batch code to view its passport.
                </p>

                <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-3 focus-within:border-blue-500">
                  <Search size={19} className="text-slate-400" />
                  <input
                    type="text"
                    value={batchCode}
                    onChange={(e) => setBatchCode(e.target.value)}
                    placeholder="e.g. STL-2026-001"
                    className="w-full bg-transparent text-sm outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!batchCode.trim()}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ShieldCheck size={18} />
                  {DEMO_MODE ? "View Demo Passport" : "Verify Steel Passport"}
                </button>

                <Link
                  href="/passport"
                  className="mt-3 flex items-center justify-center gap-2 text-xs font-medium text-blue-600 hover:underline"
                >
                  <QrCode size={16} />
                  Open QR Scanner
                </Link>
              </form>
            </div>
          </section>

          {/* Quick Links */}
          <section>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Quick Access
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Everything you need in one place.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {quickLinks.map((item) => {
                const Icon = item.icon;

                return (
                  <Link
                    key={item.title}
                    href={item.href}
                    className="group rounded-2xl border border-slate-200 bg-white p-5 transition hover:-translate-y-1 hover:border-blue-200 hover:shadow-md"
                  >
                    <div className={`mb-4 inline-flex rounded-xl p-3 ${item.color}`}>
                      <Icon size={23} />
                    </div>

                    <h3 className="font-bold text-slate-800">
                      {item.title}
                    </h3>

                    <p className="mt-1 text-xs text-slate-500">
                      {item.description}
                    </p>

                    <div className="mt-4 flex items-center gap-1 text-xs font-semibold text-blue-600">
                      Open
                      <ArrowRight size={15} className="transition group-hover:translate-x-1" />
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>

          {/* Recent Orders */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">

            <div className="flex items-center justify-between border-b border-slate-100 p-5 sm:p-6">
              <div>
                <h2 className="font-bold text-slate-900">
                  Recent Orders
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Track your latest steel purchases.
                </p>
              </div>

              <Link
                href="/orders"
                className="flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
              >
                View All
                <ChevronRight size={16} />
              </Link>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[750px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-6 py-4">Order ID</th>
                    <th className="px-6 py-4">Product</th>
                    <th className="px-6 py-4">Quantity</th>
                    <th className="px-6 py-4">Batch ID</th>
                    <th className="px-6 py-4">Status</th>
                    <th className="px-6 py-4">Date</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {recentOrders.length ? recentOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-slate-50">
                      <td className="px-6 py-4 font-semibold text-slate-800">
                        {order.id}
                      </td>

                      <td className="px-6 py-4">
                        <p className="font-medium">{order.product}</p>
                        <p className="text-xs text-slate-500">
                          {order.grade}
                        </p>
                      </td>

                      <td className="px-6 py-4 text-slate-600">
                        {order.quantity}
                      </td>

                      <td className="px-6 py-4">
                        {order.batch ? (
                          <Link
                            href={`/passport/${encodeURIComponent(order.batch)}`}
                            className="font-medium text-blue-600 hover:underline"
                          >
                            {order.batch}
                          </Link>
                        ) : (
                          <span className="text-slate-400">Not assigned</span>
                        )}
                      </td>

                      <td className="px-6 py-4">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${
                            order.status === "Delivered"
                              ? "bg-emerald-50 text-emerald-700"
                              : order.status === "Processing"
                              ? "bg-orange-50 text-orange-700"
                              : "bg-blue-50 text-blue-700"
                          }`}
                        >
                          {order.status}
                        </span>
                      </td>

                      <td className="px-6 py-4 text-slate-500">
                        {order.date}
                      </td>
                    </tr>
                  )) : (
                    <tr>
                      <td colSpan="6" className="px-6 py-8 text-center text-slate-500">
                        No orders are available for this account yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Footer */}
          <footer className="flex flex-col justify-between gap-2 border-t border-slate-200 py-5 text-xs text-slate-500 sm:flex-row">
            <p>© 2026 ProofMesh Mart. All rights reserved.</p>
            <p>{DEMO_MODE ? "Demo mode — blockchain not connected" : "Powered by Blockchain Technology"}</p>
          </footer>

        </div>
      </main>
    </div>
  );
}

export default function BuyerDashboard() {
  return (
    <RoleRouteGuard allowedRoles={["buyer"]}>
      <BuyerDashboardContent />
    </RoleRouteGuard>
  );
}
