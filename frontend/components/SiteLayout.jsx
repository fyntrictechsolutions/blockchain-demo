
"use client";

import { usePathname } from "next/navigation";
import Navbar from "./Navbar";
import Footer from "./Footer";

export default function SiteLayout({ children }) {
  const pathname = usePathname();

  const hideHeaderAndFooter =
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/change-password" ||
    pathname === "/forgot-password" ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/buyer" ||
    pathname.startsWith("/buyer/");

  return (
    <>
      {!hideHeaderAndFooter && <Navbar />}

      <main>{children}</main>

      {!hideHeaderAndFooter && <Footer />}
    </>
  );
}
