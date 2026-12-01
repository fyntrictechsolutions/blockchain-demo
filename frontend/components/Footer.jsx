"use client";

import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import useAuth from "../services/useAuth";

export default function Footer() {
  const { isAuthenticated, role } = useAuth();

  return (
    <footer className="mt-16 bg-[#0b2f55] text-white">
      <div className="container-page grid gap-8 py-12 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-2 text-xl font-black">
            <ShieldCheck />
            ProofMesh Mart
          </div>
          <p className="mt-3 max-w-sm text-sm leading-6 text-blue-100">
            TMT steel shopping with transparent batch records and public
            material passports. Certificate integrity is verified only when a
            matching on-chain record is available.
          </p>
        </div>

        <div>
          <h3 className="font-bold">Explore</h3>
          <div className="mt-3 grid gap-2 text-sm text-blue-100">
            <Link href="/">Home</Link>
            <Link href="/shop">Shop steel</Link>
            <Link href="/passport">Verify passport</Link>
            <Link href="/scan-qr">Scan QR</Link>
            <Link href="/#how-it-works">How it works</Link>
          </div>
        </div>

        <div>
          <h3 className="font-bold">Your account</h3>
          <div className="mt-3 grid gap-2 text-sm text-blue-100">
            {!isAuthenticated ? (
              <>
                <Link href="/login">Login</Link>
                <Link href="/register">Register</Link>
              </>
            ) : role === "buyer" ? (
              <>
                <Link href="/buyer">Buyer Dashboard</Link>
                <Link href="/orders">My Orders</Link>
                <Link href="/cart">Shopping cart</Link>
              </>
            ) : (
              <p className="text-sm leading-6 text-blue-100">
                Account navigation is available in the header.
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="border-t border-white/15 py-4 text-center text-xs text-blue-100">
        © {new Date().getFullYear()} ProofMesh Mart. Certificate fingerprints
        support integrity checks; they do not prove a document&apos;s claims.
      </div>
    </footer>
  );
}
