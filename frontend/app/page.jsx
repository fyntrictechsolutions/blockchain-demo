"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  BadgeCheck,
  Boxes,
  FileCheck2,
  Fingerprint,
  PackageCheck,
  QrCode,
  ScanLine,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { createPublicClient, http, isAddress } from "viem";
import { sepolia } from "viem/chains";
import ProductCard from "../components/ProductCard";
import { getProducts, getRegisteredBatches } from "../services/productService";
import useDemoDataVersion from "../services/useDemoDataVersion";
import { DEMO_MODE } from "../services/dataMode";

const blockchainMessages = {
  checking: "Checking Sepolia connection...",
  connected: "Sepolia RPC and contract are reachable",
  demo: "Demo mode — not blockchain-verified",
  not_configured: "Sepolia connection is not configured",
  wrong_network: "RPC is connected to a different network",
  unavailable: "Sepolia connection could not be confirmed",
  no_contract: "No contract code was found at the configured address",
};
const contractAddress = process.env.NEXT_PUBLIC_CONTRACT_ADDRESS;
const rpcUrl = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL;
const blockchainConfigured = Boolean(
  contractAddress && rpcUrl && isAddress(contractAddress),
);

function getBatchProductId(batch) {
  const relatedProduct =
    typeof batch.product === "object" ? batch.product : null;
  const id =
    batch.productId ??
    batch.product_id ??
    batch.batch_product ??
    relatedProduct?.id ??
    relatedProduct?._id ??
    batch.product;
  return id === undefined || id === null ? "" : String(id);
}

function attachProductBatches(products, batches) {
  return products.map((product) => {
    const embeddedBatches = Array.isArray(product.batches) ? product.batches : [];
    const relatedBatches = batches.filter(
      (batch) => getBatchProductId(batch) === String(product.id),
    );
    const knownCodes = new Set(
      embeddedBatches
        .map((batch) => batch.batchCode || batch.batch_code)
        .filter(Boolean)
        .map((code) => String(code).toLowerCase()),
    );

    return {
      ...product,
      batches: [
        ...embeddedBatches,
        ...relatedBatches.filter((batch) => {
          const code = batch.batchCode || batch.batch_code;
          if (!code || knownCodes.has(String(code).toLowerCase())) return false;
          knownCodes.add(String(code).toLowerCase());
          return true;
        }),
      ],
    };
  });
}

function PassportPreview({ entry }) {
  if (!entry) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white/95 p-6 text-slate-800 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-blue-100 p-3 text-blue-800">
            <ShieldCheck size={25} />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
              Material passport
            </p>
            <p className="font-bold">Public batch record</p>
          </div>
        </div>
        <p className="mt-5 text-sm leading-6 text-slate-600">
          Enter a Batch ID or scan its QR code to load the actual product,
          certificate, and custody details. No sample passport data is shown.
        </p>
        <Link
          href="/passport"
          className="mt-5 inline-flex items-center gap-2 font-bold text-blue-800 hover:text-blue-950"
        >
          Look up a batch <ArrowRight size={17} />
        </Link>
      </div>
    );
  }

  const { product, batch } = entry;
  const batchCode = batch.batchCode || batch.batch_code || "Batch ID not provided";
  const grade =
    batch.grade ||
    batch.steel_grade ||
    batch.steelGrade ||
    product.steelGrade ||
    product.grade ||
    "Not provided";
  const quantity = batch.quantity ?? batch.batch_quantity;
  const holder =
    batch.current_holder ||
    batch.manufacturer_name ||
    batch.product_brand ||
    "";

  return (
    <div className="rounded-2xl bg-white p-5 text-slate-800 shadow-2xl sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-blue-100 p-3 text-blue-800">
            <ShieldCheck size={25} />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
              Material passport
            </p>
            <p className="font-bold">{batchCode}</p>
          </div>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-600">
          Record preview
        </span>
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl bg-slate-50 p-3">
          <dt className="text-xs text-slate-500">Product</dt>
          <dd className="mt-1 font-semibold">{product.name || "Not provided"}</dd>
        </div>
        <div className="rounded-xl bg-slate-50 p-3">
          <dt className="text-xs text-slate-500">Steel grade</dt>
          <dd className="mt-1 font-semibold">{grade}</dd>
        </div>
        <div className="rounded-xl bg-slate-50 p-3">
          <dt className="text-xs text-slate-500">Registered quantity</dt>
          <dd className="mt-1 font-semibold">
            {quantity === undefined || quantity === null || quantity === ""
              ? "Not provided"
              : `${quantity} tonnes`}
          </dd>
        </div>
        <div className="rounded-xl bg-slate-50 p-3">
          <dt className="text-xs text-slate-500">Manufacturer / holder</dt>
          <dd className="mt-1 font-semibold">{holder || "Not provided"}</dd>
        </div>
      </dl>

      <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">
        Batch information is not itself a certificate verification. Open the
        passport to check its certificate against an on-chain record when
        available.
      </p>
      <Link
        href={`/passport/${encodeURIComponent(batchCode)}`}
        className="mt-4 inline-flex items-center gap-2 font-bold text-blue-800 hover:text-blue-950"
      >
        View this passport <ArrowRight size={17} />
      </Link>
    </div>
  );
}

export default function HomePage() {
  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [productError, setProductError] = useState("");
  const [batchError, setBatchError] = useState("");
  const [blockchainState, setBlockchainState] = useState(
    DEMO_MODE ? "demo" : blockchainConfigured ? "checking" : "not_configured",
  );
  const dataVersion = useDemoDataVersion();

  useEffect(() => {
    let active = true;

    Promise.allSettled([getProducts(), getRegisteredBatches()]).then(
      ([productResult, batchResult]) => {
        if (!active) return;

        if (productResult.status === "fulfilled") {
          setProducts(productResult.value);
          setProductError("");
        } else {
          setProducts([]);
          setProductError(
            productResult.reason?.message || "Unable to load steel products.",
          );
        }

        if (batchResult.status === "fulfilled") {
          setBatches(batchResult.value);
          setBatchError("");
        } else {
          setBatches([]);
          setBatchError(
            batchResult.reason?.message || "Unable to load batch records.",
          );
        }
        setLoading(false);
      },
    );

    return () => {
      active = false;
    };
  }, [dataVersion]);

  useEffect(() => {
    if (DEMO_MODE || !blockchainConfigured) return undefined;

    let active = true;
    async function checkBlockchainConnection() {
      try {
      const client = createPublicClient({
        chain: sepolia,
        transport: http(rpcUrl),
      });
      const [chainId, bytecode] = await Promise.all([
        client.getChainId(),
        client.getBytecode({ address: contractAddress }),
      ]);
      if (!active) return;
      if (chainId !== sepolia.id) {
        setBlockchainState("wrong_network");
      } else if (!bytecode || bytecode === "0x") {
        setBlockchainState("no_contract");
      } else {
        setBlockchainState("connected");
      }
      } catch {
        if (active) setBlockchainState("unavailable");
      }
    }

    checkBlockchainConnection();
    return () => {
      active = false;
    };
  }, []);

  const productsWithBatches = useMemo(
    () => attachProductBatches(products, batches),
    [products, batches],
  );
  const featuredProducts = productsWithBatches.slice(0, 3);
  const passportEntry = productsWithBatches
    .flatMap((product) =>
      (product.batches || []).map((batch) => ({ product, batch })),
    )
    .find(({ batch }) => batch.batchCode || batch.batch_code);
  const statusStyles =
    blockchainState === "connected"
      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
      : blockchainState === "demo" ||
          blockchainState === "not_configured" ||
          blockchainState === "checking"
        ? "border-amber-200 bg-amber-50 text-amber-950"
        : "border-red-200 bg-red-50 text-red-900";

  return (
    <>
      <section className="relative isolate overflow-hidden bg-[#0b2f55] text-white">
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_75%_25%,rgba(245,158,11,0.2),transparent_38%),linear-gradient(135deg,#0b2f55,#071b32)]"
        />
        <div className="container-page grid gap-12 py-16 sm:py-20 lg:grid-cols-[1.05fr_.95fr] lg:items-center lg:py-24">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm font-semibold text-blue-100">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              TMT steel marketplace · public batch passports
            </span>
            <h1 className="mt-6 max-w-3xl text-4xl font-black leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
              Trusted Steel.
              <span className="block text-amber-400">Verified Every Batch.</span>
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-7 text-blue-100 sm:text-lg sm:leading-8">
              Explore quality TMT steel products and discover the transparency
              behind every batch through material passports and certificate
              checks.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/shop"
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-3 font-bold text-slate-950 transition hover:bg-amber-300"
              >
                Explore Steel <ArrowRight size={18} />
              </Link>
              <Link
                href="/passport"
                className="inline-flex items-center gap-2 rounded-xl border border-white/35 px-5 py-3 font-bold text-white transition hover:bg-white/10"
              >
                <ShieldCheck size={18} /> Verify Passport
              </Link>
              <Link
                href="/#how-it-works"
                className="inline-flex items-center gap-2 rounded-xl px-4 py-3 font-semibold text-blue-100 transition hover:text-white"
              >
                How It Works <ArrowDown size={17} />
              </Link>
            </div>

            <div
              role="status"
              className={`mt-8 flex max-w-xl items-start gap-3 rounded-xl border p-4 text-sm ${statusStyles}`}
            >
              <BadgeCheck size={19} className="mt-0.5 shrink-0" />
              <div>
                <p className="font-bold">{blockchainMessages[blockchainState]}</p>
                <p className="mt-1 leading-5">
                  {blockchainState === "demo"
                    ? "Demo products and passports are stored locally and are not blockchain-verified."
                    : blockchainState === "connected"
                      ? "This confirms a reachable Sepolia contract only. Each batch still needs its own matching on-chain record."
                      : blockchainState === "checking"
                        ? "Connection status is being checked; no verification claim is made."
                        : "Certificate verification must be confirmed for each batch on its passport page."}
                </p>
              </div>
            </div>
          </div>

          <div className="relative">
            <div
              aria-hidden="true"
              className="absolute -inset-5 rounded-[2rem] bg-blue-400/10 blur-2xl"
            />
            <div className="relative grid gap-4 sm:grid-cols-[.8fr_1.2fr] sm:items-center">
              <div className="order-2 space-y-3 sm:order-1">
                <div className="rounded-2xl border border-white/10 bg-white/10 p-4 backdrop-blur">
                  <Fingerprint className="text-amber-400" size={23} />
                  <p className="mt-3 text-sm font-bold">Certificate fingerprint</p>
                  <p className="mt-1 text-xs leading-5 text-blue-100">
                    SHA-256 comparison, when a live contract record is available
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/10 p-4 backdrop-blur">
                  <Boxes className="text-amber-400" size={23} />
                  <p className="mt-3 text-sm font-bold">Batch-level details</p>
                  <p className="mt-1 text-xs leading-5 text-blue-100">
                    Product, grade and quantity from available records
                  </p>
                </div>
              </div>
              <div className="order-1 sm:order-2">
                <PassportPreview entry={passportEntry} />
              </div>
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-7 -left-7 hidden w-40 rotate-[-18deg] gap-3 opacity-80 sm:grid"
            >
              <span className="h-3 rounded-full bg-gradient-to-r from-slate-300 via-white to-slate-500 shadow-lg" />
              <span className="h-3 rounded-full bg-gradient-to-r from-slate-400 via-slate-100 to-slate-500 shadow-lg" />
              <span className="h-3 rounded-full bg-gradient-to-r from-slate-300 via-white to-slate-500 shadow-lg" />
            </div>
          </div>
        </div>
      </section>

      <section id="featured-products" className="container-page scroll-mt-24 py-16 sm:py-20">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-bold uppercase tracking-widest text-blue-700">
              The steel catalogue
            </p>
            <h2 className="section-title mt-2">Featured Steel Products</h2>
            <p className="muted mt-2 max-w-2xl">
              Product names, grades, prices and batch quantities come from the
              active catalogue and registered batch records.
            </p>
          </div>
          <Link
            className="inline-flex items-center gap-2 font-bold text-blue-800 hover:text-blue-950"
            href="/shop"
          >
            View All Products <ArrowRight size={17} />
          </Link>
        </div>

        {loading ? (
          <div
            className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
            aria-label="Loading featured products"
          >
            {[0, 1, 2].map((item) => (
              <div
                key={item}
                className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-slate-100"
              />
            ))}
          </div>
        ) : productError ? (
          <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
            Unable to load steel products: {productError}
          </p>
        ) : featuredProducts.length ? (
          <>
            {batchError && (
              <p
                role="status"
                className="mb-5 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
              >
                Product details loaded, but registered batch information is
                temporarily unavailable.
              </p>
            )}
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {featuredProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center">
            <PackageCheck className="mx-auto text-slate-400" size={34} />
            <p className="mt-3 font-semibold text-slate-800">
              Steel products will appear here when available.
            </p>
            <p className="muted mt-1 text-sm">
              Check back soon or browse the complete catalogue.
            </p>
            <Link href="/shop" className="btn-secondary mt-5">
              Browse steel
            </Link>
          </div>
        )}
      </section>

      <section className="bg-slate-50 py-16 sm:py-20">
        <div className="container-page">
          <div className="mx-auto max-w-3xl text-center">
            <p className="font-bold uppercase tracking-widest text-blue-700">
              More than a marketplace
            </p>
            <h2 className="section-title mt-2">
              A clearer record for every steel batch
            </h2>
            <p className="muted mt-3 leading-7">
              Material passports connect product and batch details with
              certificate fingerprints. Blockchain can make recorded proofs
              inspectable; it does not independently prove that a certificate&apos;s
              claims are truthful.
            </p>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {[
              {
                icon: Fingerprint,
                title: "Certificate integrity",
                text: "The backend calculates a SHA-256 fingerprint for an uploaded PDF. A passport can compare the PDF with a contract record when one exists. A matching fingerprint proves file integrity, not the truth of the certificate contents.",
              },
              {
                icon: Boxes,
                title: "Batch transparency",
                text: "View a batch code, product, steel grade and registered quantity using the public record. Manufacturer or holder details appear only when supplied by the API.",
              },
              {
                icon: Truck,
                title: "Custody history",
                text: "A passport can display recorded custody events when the backend provides them. This backend currently has no custody-history endpoint, so no events are invented or displayed.",
              },
            ].map(({ icon: Icon, title, text }) => (
              <article className="card p-6" key={title}>
                <div className="mb-4 inline-flex rounded-xl bg-blue-50 p-3 text-blue-800">
                  <Icon size={24} />
                </div>
                <h3 className="text-lg font-bold text-slate-900">{title}</h3>
                <p className="muted mt-2 text-sm leading-6">{text}</p>
              </article>
            ))}
          </div>
          {!DEMO_MODE && blockchainState !== "connected" && (
            <p className="mx-auto mt-6 max-w-3xl rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
              Live Sepolia verification is not currently confirmed. The
              backend&apos;s batch-registration endpoint still creates a pending
              simulated transaction reference rather than submitting a
              blockchain transaction.
            </p>
          )}
        </div>
      </section>

      <section className="container-page py-16 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-[.9fr_1.1fr] lg:items-center">
          <div>
            <p className="font-bold uppercase tracking-widest text-blue-700">
              Open to everyone
            </p>
            <h2 className="section-title mt-2">
              Verify Your Steel. Trust Every Batch.
            </h2>
            <p className="muted mt-4 leading-7">
              Anyone can look up a public material passport without creating an
              account. Enter the Batch ID or scan its registered QR code.
            </p>
            <div className="mt-5 flex items-center gap-3 text-sm text-slate-700">
              <ShieldCheck className="shrink-0 text-emerald-700" size={19} />
              Public passport lookup; no sign-in required
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="inline-flex rounded-xl bg-blue-50 p-3 text-blue-800">
                <FileCheck2 size={24} />
              </div>
              <h3 className="mt-4 text-lg font-bold">Verify Passport</h3>
              <p className="muted mt-2 min-h-12 text-sm leading-6">
                Manually enter a Batch ID to view its material passport and
                available certificate checks.
              </p>
              <Link className="btn-primary mt-5 w-full" href="/passport">
                Enter Batch ID <ArrowRight size={17} />
              </Link>
            </article>

            <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="inline-flex rounded-xl bg-amber-50 p-3 text-amber-700">
                <ScanLine size={24} />
              </div>
              <h3 className="mt-4 text-lg font-bold">Scan QR</h3>
              <p className="muted mt-2 min-h-12 text-sm leading-6">
                Use your device camera to read a registered batch QR code, or
                enter its Batch ID manually.
              </p>
              <Link
                className="btn-secondary mt-5 w-full"
                href="/scan-qr"
              >
                <QrCode size={17} /> Open Scanner
              </Link>
            </article>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="scroll-mt-24 bg-[#0b2f55] py-16 text-white sm:py-20">
        <div className="container-page">
          <div className="mx-auto max-w-3xl text-center">
            <p className="font-bold uppercase tracking-widest text-amber-300">
              From batch to passport
            </p>
            <h2 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">
              How ProofMesh Works
            </h2>
            <p className="mt-3 leading-7 text-blue-100">
              The current frontend supports public batch lookups and on-chain
              reads. Live registration writes and custody transfers still
              require backend integration.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                number: "01",
                icon: Boxes,
                title: "Manufacturer registers a batch",
                text: "Batch information and the quality certificate PDF are submitted through the existing registration workflow. Currently, registration requires the backend admin role; separate manufacturer sign-in is not implemented.",
              },
              {
                number: "02",
                icon: Fingerprint,
                title: "Certificate fingerprint is calculated",
                text: "The backend computes a SHA-256 fingerprint. Its current registration flow does not submit a live Sepolia transaction; it returns a pending simulated reference.",
              },
              {
                number: "03",
                icon: PackageCheck,
                title: "Buyer purchases steel",
                text: "Buyers can browse the catalogue, add available products to their cart and place an order.",
              },
              {
                number: "04",
                icon: ScanLine,
                title: "Anyone can verify",
                text: "Scan the batch QR or enter its ID to open the public passport and check the available certificate and batch records.",
              },
            ].map(({ number, icon: Icon, title, text }) => (
              <article
                className="rounded-2xl border border-white/15 bg-white/5 p-5"
                key={number}
              >
                <div className="flex items-center justify-between">
                  <span className="text-3xl font-black text-amber-300">
                    {number}
                  </span>
                  <Icon className="text-blue-200" size={24} />
                </div>
                <h3 className="mt-5 font-bold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-blue-100">{text}</p>
              </article>
            ))}
          </div>

          <p className="mx-auto mt-7 max-w-3xl text-center text-sm leading-6 text-blue-100">
            The blockchain stores a fingerprint and transaction metadata—not
            the certificate PDF itself. A matching fingerprint shows that the
            checked file matches the recorded file; it does not prove that the
            certificate&apos;s original claims were accurate.
          </p>
        </div>
      </section>

      <section className="container-page py-16 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-[.8fr_1.2fr] lg:items-center">
          <div>
            <p className="font-bold uppercase tracking-widest text-blue-700">
              Trust through transparency
            </p>
            <h2 className="section-title mt-2">
              Know what the record proves
            </h2>
            <p className="muted mt-3 leading-7">
              Blockchain records can make a stored fingerprint and confirmed
              transaction publicly inspectable. They do not independently
              certify the origin or truthfulness of a document.
            </p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {[
              "Compare a certificate with its recorded fingerprint",
              "Review transparent batch information",
              "Trace custody events when recorded and available",
              "Inspect confirmed public transaction records",
              "Detect a certificate file that has been altered",
            ].map((item) => (
              <li
                key={item}
                className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm font-medium leading-6 text-slate-800"
              >
                <ShieldCheck className="mt-0.5 shrink-0 text-blue-700" size={19} />
                {item}
              </li>
            ))}
          </ul>
        </div>
        {!DEMO_MODE && (
          <p className="mt-7 rounded-xl bg-slate-100 p-4 text-sm leading-6 text-slate-700">
            No transaction hash or certificate verification is presented as
            confirmed here. The current backend does not submit live batch
            registration transactions; verify each passport against the
            configured Sepolia contract.
          </p>
        )}
      </section>
    </>
  );
}
