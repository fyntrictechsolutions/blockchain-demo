
"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Menu,
  ShieldCheck,
  ShoppingCart,
  X,
} from "lucide-react";

import { useCart } from "../context/CartContext";
import {
  logoutUser,
  normalizeRole,
} from "../services/authService";
import useAuth from "../services/useAuth";

export default function Navbar() {
  const { cartItems } = useCart();
  const pathname = usePathname();
  const router = useRouter();

  const { isAuthenticated, role } = useAuth();

  const [open, setOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [activeHash, setActiveHash] = useState("");

  const normalizedRole = normalizeRole(role);

  const isAdmin =
    isAuthenticated && normalizedRole === "manufacturer";

  const isBuyer =
    isAuthenticated && normalizedRole === "buyer";

  const links = [
    ["Home", "/"],
    ["Shop Steel", "/shop"],
    ["Verify Passport", "/passport"],
    ["Scan QR", "/scan-qr"],
    ["How It Works", "/#how-it-works"],
  ];

  const dashboardLink = isAdmin
    ? ["Admin Dashboard", "/admin"]
    : isBuyer
      ? ["Buyer Dashboard", "/buyer"]
      : null;

  // Track active URL hash
  useEffect(() => {
    const updateHash = () => {
      setActiveHash(window.location.hash);
    };

    updateHash();

    window.addEventListener("hashchange", updateHash);

    return () => {
      window.removeEventListener("hashchange", updateHash);
    };
  }, []);

  // Logout
  async function handleLogout() {
    setLogoutError("");

    try {
      const result = await logoutUser();

      if (result.warning) {
        setLogoutError(result.warning);
      }

      router.replace("/login");
    } catch (error) {
      setLogoutError(
        error.message || "Unable to log out."
      );
    }
  }

  // Close mobile menu
  function closeMenu() {
    setOpen(false);
  }

  // Active navigation link
  function isActive(href) {
    if (href === "/#how-it-works") {
      return (
        pathname === "/" &&
        activeHash === "#how-it-works"
      );
    }

    if (href === "/passport") {
      return (
        pathname === "/passport" ||
        pathname.startsWith("/passport/")
      );
    }

    return pathname === href;
  }

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/95 backdrop-blur">

      <div className="container-page flex min-h-[72px] items-center justify-between gap-4">

        {/* LOGO */}

        <Link
          href="/"
          className="flex items-center gap-2"
          onClick={closeMenu}
        >
          <span className="rounded-xl bg-blue-900 p-2 text-white">
            <ShieldCheck size={23} />
          </span>

          <span className="text-lg font-black tracking-tight">
            ProofMesh{" "}
            <span className="text-blue-700">Mart</span>
          </span>
        </Link>

        {/* DESKTOP NAVIGATION */}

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
              aria-current={
                isActive(href) ? "page" : undefined
              }
            >
              {label}
            </Link>
          ))}
        </nav>

        {/* RIGHT ACTIONS */}

        <div className="flex items-center gap-3">

          {/* BUYER CART */}

          {isBuyer && (
            <Link
              href="/cart"
              aria-label="Shopping cart"
              className="relative rounded-xl p-2.5 text-slate-700 hover:bg-slate-100"
            >
              <ShoppingCart size={19} />

              {cartItems.length > 0 && (
                <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 px-1 text-xs font-black text-slate-900">
                  {cartItems.reduce(
                    (sum, item) => sum + item.quantity,
                    0
                  )}
                </span>
              )}
            </Link>
          )}

          {/* DESKTOP LOGIN / LOGOUT */}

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
                  className="text-sm font-bold text-red-700 hover:text-red-900"
                >
                  Log out
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="text-sm font-bold text-slate-700 hover:text-blue-800"
                >
                  Login
                </Link>

                <Link
                  href="/register"
                  className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white hover:bg-blue-800"
                >
                  Register
                </Link>
              </>
            )}

          </div>

          {/* MOBILE MENU BUTTON */}

          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            className="rounded-lg border border-slate-300 p-2 2xl:hidden"
            aria-label={
              open ? "Close navigation" : "Open navigation"
            }
            aria-expanded={open}
          >
            {open ? <X /> : <Menu />}
          </button>

        </div>
      </div>

      {/* LOGOUT MESSAGE */}

      {logoutError && (
        <p
          role="status"
          className="container-page pb-2 text-xs text-amber-800"
        >
          {logoutError}
        </p>
      )}

      {/* MOBILE NAVIGATION */}

      {open && (
        <nav
          aria-label="Mobile navigation"
          className="container-page grid gap-1 pb-4 2xl:hidden"
        >

          {links.map(([label, href]) => (
            <Link
              key={href}
              href={href}
              onClick={closeMenu}
              className={`rounded-lg px-3 py-2 font-semibold hover:bg-slate-100 ${
                isActive(href)
                  ? "bg-blue-50 text-blue-800"
                  : ""
              }`}
              aria-current={
                isActive(href) ? "page" : undefined
              }
            >
              {label}
            </Link>
          ))}

          {isAuthenticated ? (
            <>

              {/* DASHBOARD */}

              {dashboardLink && (
                <Link
                  href={dashboardLink[1]}
                  onClick={closeMenu}
                  className="rounded-lg px-3 py-2 font-semibold text-blue-800 hover:bg-blue-50"
                >
                  {dashboardLink[0]}
                </Link>
              )}

              {/* CHANGE PASSWORD */}

              <Link
                href="/change-password"
                onClick={closeMenu}
                className="rounded-lg px-3 py-2 font-semibold hover:bg-slate-100"
              >
                Change password
              </Link>

              {/* LOGOUT */}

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
                href="/login"
                onClick={closeMenu}
                className="rounded-lg px-3 py-2 font-semibold hover:bg-slate-100"
              >
                Login
              </Link>

              <Link
                href="/register"
                onClick={closeMenu}
                className="rounded-lg px-3 py-2 font-semibold text-blue-800 hover:bg-blue-50"
              >
                Create Buyer Account
              </Link>

            </>
          )}

        </nav>
      )}

    </header>
  );
}
