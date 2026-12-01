"use client";

import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import StatusBadge from "../../../../components/StatusBadge";
import { API_BASE } from "../../../../services/api";
import { getPassport } from "../../../../services/orderService";
import { DEMO_MODE } from "../../../../services/dataMode";
import { getDemoPassportCertificate } from "../../../../services/demoDataService";
import useDemoDataVersion from "../../../../services/useDemoDataVersion";

const abi = [
  {
    type: "function",
    name: "getBatch",
    stateMutability: "view",
    inputs: [{ name: "batchCode", type: "string" }],
    outputs: [
      { name: "docHash", type: "bytes32" },
      { name: "registeredAt", type: "uint256" },
      { name: "currentHolder", type: "string" },
    ],
  },
];

function getOnchainValues(record) {
  return {
    certificateHash: record?.docHash ?? record?.[0],
    registeredAt: record?.registeredAt ?? record?.[1],
    currentHolder: record?.currentHolder ?? record?.[2],
  };
}

function getCertificateUrl(batch, response) {
  const certificate =
    batch.certificate ||
    response.certificate ||
    batch.quality_certificate ||
    response.quality_certificate;
  return (
    batch.certificate_url ||
    response.certificate_url ||
    batch.quality_certificate_url ||
    response.quality_certificate_url ||
    certificate?.url ||
    (typeof certificate === "string" ? certificate : "")
  );
}

async function hashPdf(blob) {
  if (blob.size === 0 || blob.size > 10 * 1024 * 1024) {
    throw new Error("The uploaded certificate must be non-empty and no larger than 10 MB.");
  }
  const buffer = await blob.arrayBuffer();
  const signature = new TextDecoder().decode(buffer.slice(0, 5));
  if (signature !== "%PDF-") {
    throw new Error("The uploaded certificate does not have a valid PDF signature.");
  }
  if (!globalThis.crypto?.subtle) {
    throw new Error("Secure certificate hashing is unavailable in this browser.");
  }

  const digest = await globalThis.crypto.subtle.digest("SHA-256", buffer);
  return (
    "0x" +
    Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")
  );
}

function createBlockchainClient() {
  const address = process.env.NEXT_PUBLIC_CONTRACT_ADDRESS;
  const rpc = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL;
  if (!address || !rpc) {
    throw new Error(
      "Blockchain verification is unavailable: configure the Sepolia contract address and RPC URL.",
    );
  }
  return {
    address,
    client: createPublicClient({ chain: sepolia, transport: http(rpc) }),
  };
}

async function readBatchOnchain(batchCode) {
  const { address, client } = createBlockchainClient();
  return client.readContract({
    address,
    abi,
    functionName: "getBatch",
    args: [batchCode],
  });
}

export default function PassportPage() {
  const params = useParams();
  const code = Array.isArray(params.code) ? params.code[0] : params.code;
  const [data, setData] = useState(null);
  const [dataCode, setDataCode] = useState("");
  const [loadedCode, setLoadedCode] = useState("");
  const [error, setError] = useState("");
  const [chainResult, setChainResult] = useState({
    code: "",
    record: null,
    error: "",
  });
  const [verificationResult, setVerificationResult] = useState({
    code: "",
    status: "not_checked",
  });
  const [demoCertificate, setDemoCertificate] = useState({
    code: "",
    url: "",
    error: "",
  });
  const [checking, setChecking] = useState(false);
  const dataVersion = useDemoDataVersion();
  const loading = loadedCode !== code;
  const chainRecord = chainResult.code === code ? chainResult.record : null;
  const chainError = chainResult.code === code ? chainResult.error : "";
  const verification =
    DEMO_MODE
      ? "demo"
      : verificationResult.code === code
      ? verificationResult.status
      : "not_checked";

  useEffect(() => {
    let active = true;

    getPassport(code)
      .then((responseData) => {
        if (active) {
          setData(responseData);
          setDataCode(code);
          setError("");
        }
      })
      .catch((requestError) => {
        if (active) {
          setData(null);
          setDataCode(code);
          setError(requestError.message);
        }
      })
      .finally(() => {
        if (active) setLoadedCode(code);
      });

    if (!DEMO_MODE) {
      readBatchOnchain(decodeURIComponent(code))
        .then((record) => {
          if (active) {
            setChainResult({
              code,
              record: getOnchainValues(record),
              error: "",
            });
          }
        })
        .catch((requestError) => {
          if (active) {
            setChainResult({ code, record: null, error: requestError.message });
          }
        });
    }

    return () => {
      active = false;
    };
  }, [code, dataVersion]);

  useEffect(() => {
    if (!DEMO_MODE || dataCode !== code || !data) return undefined;
    let active = true;
    let objectUrl = "";
    getDemoPassportCertificate(code)
      .then((file) => {
        if (!file) throw new Error("No PDF is stored for this demo batch.");
        objectUrl = URL.createObjectURL(file);
        if (active) setDemoCertificate({ code, url: objectUrl, error: "" });
      })
      .catch((certificateError) => {
        if (active) {
          setDemoCertificate({ code, url: "", error: certificateError.message });
        }
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [code, data, dataCode, dataVersion]);

  async function verifyUploadedCertificate() {
    if (DEMO_MODE) {
      setVerificationResult({ code, status: "demo" });
      return;
    }
    setChecking(true);
    setVerificationResult({ code, status: "not_checked" });
    setError("");

    try {
      const response = data?.batch || data;
      const batch = response.batch || response;
      const certificateUrl = getCertificateUrl(batch, data);
      if (!certificateUrl) {
        throw new Error(
          "The public passport API did not provide a certificate PDF URL.",
        );
      }

      const url = new URL(certificateUrl, `${API_BASE}/`);
      const pdfResponse = await fetch(url);
      if (!pdfResponse.ok) {
        throw new Error(
          `Unable to fetch the uploaded certificate (${pdfResponse.status}).`,
        );
      }
      const localHash = await hashPdf(await pdfResponse.blob());
      const record = await readBatchOnchain(decodeURIComponent(code));
      const onchain = getOnchainValues(record);
      setChainResult({ code, record: onchain, error: "" });
      if (
        typeof onchain.certificateHash !== "string" ||
        !/^0x[0-9a-f]{64}$/i.test(onchain.certificateHash)
      ) {
        throw new Error("The smart contract returned no valid certificate hash.");
      }

      setVerificationResult({
        code,
        status:
          localHash.toLowerCase() === onchain.certificateHash.toLowerCase()
            ? "verified"
            : "altered",
      });
    } catch (verificationError) {
      setVerificationResult({ code, status: "error" });
      setError(verificationError.message);
    } finally {
      setChecking(false);
    }
  }

  if (loading) {
    return <div className="container-page py-16">Loading batch passport...</div>;
  }

  if (!data || dataCode !== code) {
    return (
      <div className="container-page py-16 text-red-700">
        {error || "Passport not found."}
      </div>
    );
  }

  const response = data.batch || data;
  const batch = response.batch || response;
  const product =
    typeof batch.product === "object" && batch.product
      ? batch.product
      : response.product || {};
  const batchCode = batch.batch_code || batch.batchCode || decodeURIComponent(code);
  const passportUrl =
    typeof window !== "undefined" ? window.location.href : `/passport/${code}`;
  const timeline =
    response.custody_timeline ||
    response.custody_history ||
    response.custody ||
    batch.custody_history ||
    [];
  const txHash =
    batch.transaction_hash ||
    batch.tx_hash ||
    batch.blockchain_transaction_hash ||
    response.transaction_hash ||
    response.tx_hash ||
    "";
  const chainTimestamp = chainRecord?.registeredAt
    ? new Date(Number(chainRecord.registeredAt) * 1000).toLocaleString()
    : "";
  const registeredAt =
    batch.registered_at ||
    batch.created_at ||
    batch.createdAt ||
    response.registered_at ||
    response.created_at ||
    chainTimestamp;
  const currentHolder =
    batch.current_holder ||
    batch.currentHolder ||
    chainRecord?.currentHolder ||
    response.current_holder ||
    "—";
  const badgeStatus =
    verification === "demo"
      ? "demo only — not verified"
      : verification === "error"
      ? "failed"
      : verification === "not_checked"
        ? "pending"
        : verification;

  return (
    <section className="container-page py-12">
      <p className="font-bold uppercase tracking-widest text-blue-700">
        Public material passport
      </p>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="section-title">{batchCode}</h1>
        <StatusBadge status={badgeStatus} />
      </div>

      <div className="mt-8 grid gap-6 md:grid-cols-[1fr_260px]">
        <div className="card p-6">
          <h2 className="text-xl font-bold">Batch information</h2>
          <dl className="mt-5 grid gap-4 sm:grid-cols-2">
            {[
              ["Product", batch.product_name || product.name || "—"],
              [
                "Brand",
                batch.product_brand ||
                  batch.steel_brand ||
                  product.steelBrand ||
                  product.steel_brand ||
                  product.brand ||
                  "—",
              ],
              ["Steel Grade", batch.steel_grade || batch.steelGrade || batch.grade || "—"],
              ["Manufacturing Date", batch.manufacturing_date || batch.manufacturingDate || "—"],
              ["Quantity", batch.quantity == null ? "—" : `${batch.quantity} tonnes`],
              ["Current Holder", currentHolder],
              ["Registration Timestamp", registeredAt || "—"],
              ["Blockchain Transaction Hash", txHash || "—"],
              [
                "Certificate",
                batch.certificate_name ||
                  batch.certificate?.name ||
                  (typeof batch.certificate === "string"
                    ? batch.certificate.split("/").pop()
                    : "—"),
              ],
              [
                DEMO_MODE
                  ? "Local PDF SHA-256 (demo)"
                  : "Certificate SHA-256",
                batch.certificate_hash || batch.certificate?.sha256 || "—",
              ],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-sm text-slate-500">{label}</dt>
                <dd className="mt-1 break-all font-bold">{value}</dd>
              </div>
            ))}
          </dl>

          <h2 className="mt-8 text-xl font-bold">Certificate verification</h2>
          <p className="muted mt-2 text-sm">
            {DEMO_MODE
              ? "Demo mode stores the PDF locally. Certificate and blockchain verification are intentionally disabled."
              : "The passport API supplies the uploaded PDF. This browser hashes that file and compares it directly with the stored hash read from the Sepolia smart contract."}
          </p>
          {DEMO_MODE ? (
            <p className="mt-4 rounded-lg bg-amber-50 p-4 text-sm font-semibold text-amber-900">
              Demo only — no certificate verification was performed.
            </p>
          ) : (
            <button
              type="button"
              onClick={verifyUploadedCertificate}
              disabled={checking}
              className="btn-primary mt-4 disabled:opacity-50"
            >
              {checking ? "Verifying certificate..." : "Verify Uploaded Certificate"}
            </button>
          )}
          {DEMO_MODE && demoCertificate.url && (
            <a
              href={demoCertificate.url}
              download={batch.certificate_name || "demo-certificate.pdf"}
              className="mt-4 inline-block text-sm font-semibold text-blue-800 underline"
            >
              Download locally stored certificate
            </a>
          )}
          {DEMO_MODE && demoCertificate.error && (
            <p className="mt-3 text-sm text-amber-800">{demoCertificate.error}</p>
          )}
          {chainError && (
            <p className="mt-3 text-sm text-amber-800">{chainError}</p>
          )}
          {chainRecord?.certificateHash && (
            <p className="mt-3 break-all font-mono text-xs text-slate-500">
              On-chain certificate hash: {chainRecord.certificateHash}
            </p>
          )}
          {verification === "verified" && (
            <p className="mt-4 rounded-lg bg-emerald-50 p-4 font-bold text-emerald-800">
              ✓ Verified — PDF hash matches the hash read from the blockchain.
            </p>
          )}
          {verification === "altered" && (
            <p className="mt-4 rounded-lg bg-red-50 p-4 font-bold text-red-800">
              Certificate Altered — the uploaded PDF hash differs from the
              on-chain hash.
            </p>
          )}
          {verification === "error" && (
            <p className="mt-4 rounded-lg bg-red-50 p-4 font-bold text-red-800">
              Verification Failed — {error}
            </p>
          )}

          <h2 className="mt-8 text-xl font-bold">Custody history</h2>
          <div className="mt-4 grid gap-3">
            {timeline.map((item, index) => (
              <div className="rounded-lg bg-slate-50 p-4" key={item.id || index}>
                <b>
                  {item.from_party || item.from_holder || "—"} →{" "}
                  {item.to_party || item.to_holder || "—"}
                </b>
                <p className="muted mt-1 text-xs">
                  {item.timestamp || item.created_at || "Timestamp unavailable"}
                  {" · "}
                  {item.action || item.event || "Custody transfer"}
                </p>
                <p className="muted mt-1 break-all font-mono text-xs">
                  {item.tx_hash || item.transaction_hash || "Transaction hash unavailable"}
                </p>
              </div>
            ))}
            {!timeline.length && (
              <p className="muted text-sm">
                No public custody history is available for this batch.
              </p>
            )}
          </div>
        </div>

        <aside className="card flex h-fit flex-col items-center p-6 text-center">
          <h2 className="font-bold">Scan batch passport</h2>
          <div className="mt-4 rounded-xl bg-white p-3">
            <QRCodeSVG value={passportUrl} size={180} />
          </div>
          <p className="muted mt-3 text-xs">
            Anyone with this QR code can view the public passport.
          </p>
        </aside>
      </div>
    </section>
  );
}
