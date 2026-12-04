
"use client";

import { usePathname } from "next/navigation";
import Navbar from "./Navbar";
import Footer from "./Footer";
import useAuth from "../services/useAuth";

export default function SiteLayout({ children }) {
  const pathname = usePathname();
  const { isAuthenticated, role } = useAuth();

  const hideHeaderAndFooter =
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/change-password" ||
    pathname === "/forgot-password" ||
    pathname === "/manufacturer" ||
    pathname.startsWith("/manufacturer/") ||
    pathname === "/buyer" ||
    (isAuthenticated &&
      role === "buyer" &&
      ["/shop", "/orders", "/cart", "/passport", "/scan-qr"].some(
        (route) => pathname === route || pathname.startsWith(`${route}/`),
      )
    );

  return (
    <>
      {!hideHeaderAndFooter && <Navbar />}

      <main>{children}</main>

      {!hideHeaderAndFooter && <Footer />}
    </>
  );
}
