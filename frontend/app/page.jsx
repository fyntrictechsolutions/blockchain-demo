"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, ShieldCheck, Truck, FileCheck2, Blocks } from "lucide-react";
import ProductCard from "../components/ProductCard";
import { getProducts } from "../services/productService";
import useDemoDataVersion from "../services/useDemoDataVersion";
import { DEMO_MODE } from "../services/dataMode";

export default function HomePage() {
  const [products, setProducts] = useState([]);
  const [productError, setProductError] = useState("");
  const dataVersion = useDemoDataVersion();

  useEffect(() => {
    let active = true;
    getProducts()
      .then((catalog) => {
        if (active) {
          setProducts(catalog);
          setProductError("");
        }
      })
      .catch((error) => {
        if (active) setProductError(error.message);
      });

    return () => {
      active = false;
    };
  }, [dataVersion]);

  return (
    <>
      <section className="bg-[#0b2f55] text-white">
        <div className="container-page grid gap-10 py-20 md:grid-cols-[1.1fr_.9fr] md:items-center">
          <div>
            <span className="inline-flex rounded-full border border-white/25 bg-white/10 px-4 py-2 text-sm">● {DEMO_MODE ? "Steel batch passport demo" : "Blockchain-backed material passports"}</span>
            <h1 className="mt-6 max-w-2xl text-4xl font-black leading-tight tracking-tight md:text-6xl">{DEMO_MODE ? "Traceable Steel." : "Verified Steel."}<br/><span className="text-amber-400">Trusted Construction.</span></h1>
            <p className="mt-5 max-w-xl text-lg leading-8 text-blue-100">{DEMO_MODE ? "Explore the steel marketplace workflow using data stored locally in this browser. No blockchain or certificate verification is performed." : "Buy quality TMT steel bars with transparent batch details and independently verifiable certificates."}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link className="rounded-xl bg-amber-400 px-6 py-3 font-bold text-slate-950 hover:bg-amber-300" href="/shop">Explore products <ArrowRight className="ml-2 inline" size={18}/></Link>
              <Link className="rounded-xl border border-white/40 px-6 py-3 font-bold hover:bg-white/10" href="/shop">How it works</Link>
            </div>
            <div className="mt-10 flex flex-wrap gap-7 text-sm text-blue-100"><span><ShieldCheck className="mr-2 inline" size={17}/>{DEMO_MODE ? "Local certificate hash demo" : "Verified certificates"}</span><span><Blocks className="mr-2 inline" size={17}/>{DEMO_MODE ? "Blockchain not connected" : "Blockchain proof"}</span></div>
          </div>
          <div className="rounded-3xl border border-white/15 bg-white/10 p-5 shadow-2xl backdrop-blur">
            <div className="rounded-2xl bg-white p-6 text-slate-900">
              <div className="flex items-center justify-between"><span className="text-sm font-bold text-slate-500">PASSPORT PREVIEW</span><span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">DEMO · NOT VERIFIED</span></div>
              <div className="my-7 rounded-xl bg-slate-100 p-8 text-center"><div className="text-6xl">🏗️</div><p className="mt-3 font-bold">Registered batch details</p><p className="text-sm text-slate-500">Created from the demo batch form</p></div>
              <div className="grid grid-cols-2 gap-3 text-sm"><div className="rounded-lg bg-slate-50 p-3"><p className="text-slate-500">Certificate</p><b>Local PDF hash only</b></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-slate-500">Network</p><b>Not connected</b></div></div>
              <p className="mt-4 text-xs text-slate-400">No blockchain transaction or certificate verification is simulated.</p>
            </div>
          </div>
        </div>
      </section>
      <section className="container-page py-16">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4"><div><p className="font-bold uppercase tracking-widest text-blue-700">Shop materials</p><h2 className="section-title mt-2">Featured steel products</h2><p className="muted mt-2">{DEMO_MODE ? "Explore locally saved demo products and batches." : "Explore products and their registered batches."}</p></div><Link className="font-bold text-blue-800" href="/shop">View all products <ArrowRight className="inline" size={17}/></Link></div>
        {productError ? (
          <p role="alert" className="text-sm text-red-700">{productError}</p>
        ) : products.length ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{products.slice(0,3).map((product) => <ProductCard key={product.id} product={product} />)}</div>
        ) : (
          <p className="muted">No products yet. An Admin can add products from the Admin Dashboard.</p>
        )}
      </section>
      <section className="bg-slate-50 py-16"><div className="container-page"><div className="mx-auto max-w-2xl text-center"><p className="font-bold uppercase tracking-widest text-blue-700">Why ProofMesh</p><h2 className="section-title mt-2">More confidence in every batch</h2><p className="muted mt-3">{DEMO_MODE ? "The demo lets you explore the product, batch, and passport experience locally; blockchain proof is not connected." : "Product information stays in the shop. Certificate fingerprints and custody records are anchored to the blockchain."}</p></div><div className="mt-10 grid gap-5 md:grid-cols-3">{[[ShieldCheck,DEMO_MODE ? "Local certificate hash" : "Certificate integrity",DEMO_MODE ? "Store a PDF and calculate a local SHA-256 fingerprint." : "Check whether a certificate matches its original fingerprint."],[FileCheck2,"Batch transparency","View grade, quantity, certificate and batch information."],[Truck,"Custody history",DEMO_MODE ? "Custody history is not connected in demo mode." : "Follow recorded ownership changes for a batch."]].map(([Icon,title,desc])=><div className="card p-6" key={title}><div className="mb-4 inline-flex rounded-xl bg-blue-50 p-3 text-blue-800"><Icon size={25}/></div><h3 className="text-lg font-bold">{title}</h3><p className="muted mt-2 leading-7">{desc}</p></div>)}</div></div></section>
    </>
  );
}
