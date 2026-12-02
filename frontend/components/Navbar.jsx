"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, ShieldCheck, ShoppingCart, X } from "lucide-react";
import { useCart } from "../context/CartContext";
import { logoutUser } from "../services/authService";
import useAuth from "../services/useAuth";

export default function Navbar() {
  const { cartItems } = useCart();
  const pathname = usePathname();
  const router = useRouter();
  const { isAuthenticated, role } = useAuth();
  const [open, setOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [activeHash, setActiveHash] = useState("");

  const links = [
    ["Home", "/"],
    ["Shop Steel", "/shop"],
    ["Verify Passport", "/passport"],
    ["Scan QR", "/scan-qr"],
    ["How It Works", "/#how-it-works"],
  ];
  const dashboardLink =
    isAuthenticated && role === "manufacturer"
      ? ["Manufacturer Dashboard", "/manufacturer"]
      : isAuthenticated && role === "buyer"
        ? ["Buyer Dashboard", "/buyer"]
        : null;

  useEffect(() => {
    const updateHash = () => setActiveHash(window.location.hash);
    updateHash();
    window.addEventListener("hashchange", updateHash);
    return () => window.removeEventListener("hashchange", updateHash);
  }, []);

  async function handleLogout() {
    setLogoutError("");
    try {
      const result = await logoutUser();
      if (result.warning) setLogoutError(result.warning);
    } catch (error) {
      setLogoutError(error.message);
    } finally {
      router.push("/login");
    }
  }

  const closeMenu = () => setOpen(false);
  const isActive = (href) =>
    href === "/#how-it-works"
      ? pathname === "/" && activeHash === "#how-it-works"
      : pathname === href ||
        (href === "/passport" && pathname.startsWith("/passport/"));

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="container-page flex min-h-[72px] items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2">
          <span className="rounded-xl bg-blue-900 p-2 text-white">
            <ShieldCheck size={23} />
          </span>
          <span className="text-lg font-black tracking-tight">
            ProofMesh <span className="text-blue-700">Mart</span>
          </span>
        </Link>

        <nav
          aria-label="Main navigation"
          className="hidden items-center gap-4 2xl:flex"
        >
          {links.map(([label, href]) => (
            <Link
              key={href}
              href={href}
              onClick={() => {
                if (href === "/#how-it-works") {
                  setActiveHash("#how-it-works");
                }
              }}
              className={`text-sm font-semibold ${
                isActive(href)
                  ? "text-blue-800"
                  : "text-slate-600 transition hover:text-blue-800"
              }`}
              aria-current={isActive(href) ? "page" : undefined}
            >
              {label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          {isAuthenticated && role === "buyer" && (
            <Link
              href="/cart"
              aria-label="Shopping cart"
              className="relative rounded-xl p-2.5 text-slate-700 hover:bg-slate-100"
            >
              <ShoppingCart size={19} />
              {cartItems.length > 0 && (
                <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 px-1 text-xs font-black text-slate-900">
                  {cartItems.reduce((sum, item) => sum + item.quantity, 0)}
                </span>
              )}
            </Link>
          )}
          <div className="hidden items-center gap-2 sm:flex">
            {isAuthenticated ? (
              <>
                {dashboardLink && (
                  <Link
                    href={dashboardLink[1]}
                    className="rounded-lg px-3 py-2 text-sm font-bold text-blue-800 hover:bg-blue-50"
                  >
                    {dashboardLink[0]}
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="text-sm font-bold text-red-700"
                >
                  Log out
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden text-sm font-bold text-slate-700 sm:block"
                >
                  Login
                </Link>
                <Link
                  href="/register"
                  className="hidden rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white sm:block"
                >
                  Register
                </Link>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            className="rounded-lg border border-slate-300 p-2 2xl:hidden"
            aria-label={open ? "Close navigation" : "Open navigation"}
            aria-expanded={open}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>

      {logoutError && (
        <p role="status" className="container-page pb-2 text-xs text-amber-800">
          {logoutError}
        </p>
      )}

      {open && (
        <nav
          aria-label="Mobile navigation"
          className="container-page grid gap-1 pb-4 2xl:hidden"
        >
          {links.map(([label, href]) => (
            <Link
              onClick={closeMenu}
              className={`rounded-lg px-3 py-2 font-semibold hover:bg-slate-100 ${
                isActive(href) ? "bg-blue-50 text-blue-800" : ""
              }`}
              key={href}
              href={href}
              aria-current={isActive(href) ? "page" : undefined}
            >
              {label}
            </Link>
          ))}
          {isAuthenticated ? (
            <>
              {dashboardLink && (
                <Link
                  onClick={closeMenu}
                  className="rounded-lg px-3 py-2 font-semibold text-blue-800 hover:bg-blue-50"
                  href={dashboardLink[1]}
                >
                  {dashboardLink[0]}
                </Link>
              )}
              <Link
                onClick={closeMenu}
                className="rounded-lg px-3 py-2 font-semibold hover:bg-slate-100"
                href="/change-password"
              >
                Change password
              </Link>
              <button
                type="button"
                onClick={() => {
                  closeMenu();
                  handleLogout();
                }}
                className="rounded-lg px-3 py-2 text-left font-semibold text-red-700 hover:bg-red-50"
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <Link
                onClick={closeMenu}
                className="rounded-lg px-3 py-2 font-semibold hover:bg-slate-100"
                href="/login"
              >
                Login
              </Link>
              <Link
                onClick={closeMenu}
                className="rounded-lg px-3 py-2 font-semibold hover:bg-slate-100"
                href="/register"
              >
                Create account
              </Link>
            </>
          )}
        </nav>
      )}
    </header>
  );
}
