
import "./globals.css";
import SiteLayout from "../components/SiteLayout";
import { CartProvider } from "../context/CartContext";
import { DEMO_MODE } from "../services/dataMode";
import GoogleOAuthWrapper from "../components/GoogleOAuthWrapper";

export const metadata = {
  title: DEMO_MODE
    ? "ProofMesh Mart | Steel Passport Demo"
    : "ProofMesh Mart | Verified Steel. Trusted Construction.",
  description: DEMO_MODE
    ? "Explore the ProofMesh Mart workflow with browser-local demo data."
    : "Shop TMT steel bars with blockchain-backed batch passports.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <GoogleOAuthWrapper>
          <CartProvider>
            <SiteLayout>{children}</SiteLayout>
          </CartProvider>
        </GoogleOAuthWrapper>
      </body>
    </html>
  );
}
