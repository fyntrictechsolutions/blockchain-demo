import Link from "next/link";
import { ShieldCheck } from "lucide-react";

export default function Footer() {
  return (
    <footer className="mt-16 bg-[#0b2f55] text-white">
      <div className="container-page grid gap-8 py-12 md:grid-cols-3">
        <div>
          <div className="flex items-center gap-2 text-xl font-black">
            <ShieldCheck />
            ProofMesh Mart
          </div>
          <p className="mt-3 max-w-sm text-sm leading-6 text-blue-100">
            Building-material shopping with transparent batch information and
            blockchain-backed certificate verification.
          </p>
        </div>

        <div>
          <h3 className="font-bold">Explore</h3>
          <div className="mt-3 grid gap-2 text-sm text-blue-100">
            <Link href="/shop">Shop steel</Link>
            <Link href="/orders">My orders</Link>
            <Link href="/admin">Admin Dashboard</Link>
          </div>
        </div>

        <div>
          <h3 className="font-bold">Your account</h3>
          <div className="mt-3 grid gap-2 text-sm text-blue-100">
            <Link href="/login">Login</Link>
            <Link href="/register">Register</Link>
            <Link href="/cart">Shopping cart</Link>
          </div>
        </div>
      </div>

      <div className="border-t border-white/15 py-4 text-center text-xs text-blue-100">
        © {new Date().getFullYear()} ProofMesh Mart. Demo application.
      </div>
    </footer>
  );
}
