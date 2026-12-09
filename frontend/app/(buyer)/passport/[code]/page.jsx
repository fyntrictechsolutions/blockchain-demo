
"use client";

import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import StatusBadge from "../../../../components/StatusBadge";
import { getPassport } from "../../../../services/orderService";
import { DEMO_MODE } from "../../../../services/dataMode";
import { getDemoPassportCertificate } from "../../../../services/demoDataService";
import {
  readPassportBatch,
  verifyPassportCertificate,
} from "../../../../services/passportVerification";
import useDemoDataVersion from "../../../../services/useDemoDataVersion";

function getCertificateUrl(batch, response) {
  const certificate =
    batch?.certificate ||
    response?.certificate ||
    batch?.quality_certificate ||
    response?.quality_certificate;

  return (
    batch?.certificate_url ||
    response?.certificate_url ||
    batch?.quality_certificate_url ||
    response?.quality_certificate_url ||
    certificate?.file_url ||
    certificate?.url ||
    (typeof certificate === "string" ? certificate : "")
  );
}

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString();
}

export default function PassportPage() {
  const params = useParams();

  const code = Array.isArray(params.code)
    ? params.code[0]
    : params.code;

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

  const chainRecord =
    chainResult.code === code
      ? chainResult.record
      : null;

  const chainError =
    chainResult.code === code
      ? chainResult.error
      : "";

  const verification = DEMO_MODE
    ? "demo"
    : verificationResult.code === code
      ? verificationResult.status
      : "not_checked";

  // Fetch passport information and blockchain record
  useEffect(() => {
    if (!code) return undefined;

    let active = true;

    setData(null);
    setDataCode("");
    setError("");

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
        if (active) {
          setLoadedCode(code);
        }
      });

    if (!DEMO_MODE) {
      readPassportBatch(decodeURIComponent(code))
        .then((record) => {
          if (active) {
            setChainResult({
              code,
              record,
              error: "",
            });
          }
        })
        .catch((requestError) => {
          if (active) {
            setChainResult({
              code,
              record: null,
              error: requestError.message,
            });
          }
        });
    }

    return () => {
      active = false;
    };
  }, [code, dataVersion]);

  // Load demo PDF
  useEffect(() => {
    if (!DEMO_MODE || dataCode !== code || !data) {
      return undefined;
    }

    let active = true;
    let objectUrl = "";

    getDemoPassportCertificate(code)
      .then((file) => {
        if (!file) {
          throw new Error(
            "No PDF is stored for this demo batch."
          );
        }

        objectUrl = URL.createObjectURL(file);

        if (active) {
          setDemoCertificate({
            code,
            url: objectUrl,
            error: "",
          });
        }
      })
      .catch((certificateError) => {
        if (active) {
          setDemoCertificate({
            code,
            url: "",
            error: certificateError.message,
          });
        }
      });

    return () => {
      active = false;

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [code, data, dataCode, dataVersion]);

  // Verify uploaded certificate against blockchain
  async function verifyUploadedCertificate() {
    if (DEMO_MODE) {
      setVerificationResult({
        code,
        status: "demo",
      });
      return;
    }

    setChecking(true);

    setVerificationResult({
      code,
      status: "not_checked",
    });

    setError("");

    try {
      const response = data?.batch || data;
      const batch = response.batch || response;

      const certificateUrl = getCertificateUrl(
        batch,
        response
      );

      if (!certificateUrl) {
        throw new Error(
          "Certificate PDF URL is missing from the passport API."
        );
      }

      const { record, status } =
        await verifyPassportCertificate(
          decodeURIComponent(code),
          certificateUrl
        );

      setChainResult({
        code,
        record,
        error: "",
      });

      setVerificationResult({
        code,
        status,
      });
    } catch (verificationError) {
      setVerificationResult({
        code,
        status: "error",
      });

      setError(verificationError.message);
    } finally {
      setChecking(false);
    }
  }

  if (loading) {
    return (
      <div className="container-page py-16">
        Loading batch passport...
      </div>
    );
  }

  if (!data || dataCode !== code) {
    return (
      <div className="container-page py-16 text-red-700">
        {error || "Passport not found."}
      </div>
    );
  }

  // Normalize API response
  const response = data.batch || data;
  const batch = response.batch || response;

  const product =
    typeof batch.product === "object" && batch.product
      ? batch.product
      : response.product || {};

  const certificate =
    batch.certificate ||
    response.certificate ||
    batch.quality_certificate ||
    response.quality_certificate ||
    {};

  const batchCode =
    batch.batch_code ||
    batch.batchCode ||
    decodeURIComponent(code);

  const passportUrl =
    typeof window !== "undefined"
      ? window.location.href
      : `/passport/${code}`;

  // Passport API returns blockchain events in timeline
  const timeline =
    response.timeline ||
    response.custody_timeline ||
    response.custody_history ||
    response.custody ||
    batch.timeline ||
    batch.custody_history ||
    [];

  // Latest blockchain transaction
  const latestTransaction = timeline.length
    ? timeline[timeline.length - 1]
    : {};

  const txHash =
    batch.transaction_hash ||
    batch.tx_hash ||
    batch.blockchain_transaction_hash ||
    response.transaction_hash ||
    response.tx_hash ||
    latestTransaction.tx_hash ||
    latestTransaction.transaction_hash ||
    "";

  const chainTimestamp = chainRecord?.registeredAt
    ? new Date(
        Number(chainRecord.registeredAt) * 1000
      ).toLocaleString()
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

  const certificateUrl = getCertificateUrl(
    batch,
    response
  );

  const certificateHash =
    certificate.sha256 ||
    batch.certificate_hash ||
    batch.document_hash ||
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

      {/* Page heading */}
      <p className="font-bold uppercase tracking-widest text-blue-700">
        Public material passport
      </p>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="section-title">
          {batchCode}
        </h1>

        <StatusBadge status={badgeStatus} />
      </div>

      <div className="mt-8 grid gap-6 md:grid-cols-[1fr_260px]">

        {/* Main passport information */}
        <div className="card p-6">

          {/* Batch information */}
          <h2 className="text-xl font-bold">
            Batch information
          </h2>

          <dl className="mt-5 grid gap-4 sm:grid-cols-2">

            <div>
              <dt className="text-sm text-slate-500">
                Batch ID
              </dt>
              <dd className="mt-1 break-all font-bold">
                {batchCode}
              </dd>
            </div>

            <div>
              <dt className="text-sm text-slate-500">
                Product
              </dt>
              <dd className="mt-1 font-bold">
                {batch.product_name ||
                  product.name ||
                  "—"}
              </dd>
            </div>

            <div>
              <dt className="text-sm text-slate-500">
                Steel Grade
              </dt>
              <dd className="mt-1 font-bold">
                {batch.steel_grade ||
                  batch.steelGrade ||
                  batch.grade ||
                  product.grade ||
                  product.steel_grade ||
                  "—"}
              </dd>
            </div>

            <div>
              <dt className="text-sm text-slate-500">
                Manufacturer
              </dt>
              <dd className="mt-1 font-bold">
                {batch.manufacturer ||
                  batch.manufacturer_name ||
                  response.manufacturer ||
                  "—"}
              </dd>
            </div>

            <div>
              <dt className="text-sm text-slate-500">
                Quantity
              </dt>
              <dd className="mt-1 font-bold">
                {batch.quantity == null
                  ? "—"
                  : `${batch.quantity} tonnes`}
              </dd>
            </div>

            <div>
              <dt className="text-sm text-slate-500">
                Manufacturing Date
              </dt>
              <dd className="mt-1 font-bold">
                {batch.manufacturing_date ||
                  batch.manufacturingDate ||
                  "—"}
              </dd>
            </div>

            <div>
              <dt className="text-sm text-slate-500">
                Current Holder
              </dt>
              <dd className="mt-1 font-bold">
                {currentHolder}
              </dd>
            </div>

            <div>
              <dt className="text-sm text-slate-500">
                Registration Timestamp
              </dt>
              <dd className="mt-1 font-bold">
                {formatDate(registeredAt)}
              </dd>
            </div>

          </dl>

          {/* Certificate information */}
          <h2 className="mt-8 text-xl font-bold">
            Certificate information
          </h2>

          <dl className="mt-4 grid gap-4 sm:grid-cols-2">

            <div>
              <dt className="text-sm text-slate-500">
                Certificate Type
              </dt>
              <dd className="mt-1 font-bold">
                {certificate.type ||
                  batch.certificate_name ||
                  "—"}
              </dd>
            </div>

            <div>
              <dt className="text-sm text-slate-500">
                Uploaded At
              </dt>
              <dd className="mt-1 font-bold">
                {formatDate(certificate.uploaded_at)}
              </dd>
            </div>

            <div className="sm:col-span-2">
              <dt className="text-sm text-slate-500">
                Certificate SHA-256
              </dt>
              <dd className="mt-1 break-all font-mono text-xs font-semibold">
                {certificateHash}
              </dd>
            </div>

          </dl>

        {certificateUrl && (
  <a
    href={certificateUrl}
    target="_blank"
    rel="noopener noreferrer"
    className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
  >
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M8 13h8" />
      <path d="M8 17h8" />
    </svg>

    View / Download Certificate PDF
  </a>
)}

          {!certificateUrl && (
            <p className="mt-3 text-sm text-amber-700">
              Certificate PDF URL is not available.
            </p>
          )}

          {/* Blockchain information */}
          <h2 className="mt-8 text-xl font-bold">
            Blockchain information
          </h2>

          <div className="mt-4 rounded-lg bg-slate-50 p-4">

            <p className="text-sm text-slate-500">
              Blockchain Transaction Hash
            </p>

            <p className="mt-2 break-all font-mono text-xs font-semibold">
              {txHash || "Transaction hash unavailable"}
            </p>

            {txHash && (
              <a
  href={
    latestTransaction.etherscan_url ||
    `https://sepolia.etherscan.io/tx/${txHash}`
  }
  target="_blank"
  rel="noopener noreferrer"
  className="mt-3 inline-flex items-center justify-center gap-2 rounded-lg bg-green-400 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2"
>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M14 3h7v7" />
    <path d="M10 14 21 3" />
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
  </svg>

  View Transaction on Sepolia Etherscan
</a>
            )}

            {latestTransaction.status && (
              <p className="mt-3 text-sm">
                Transaction Status:{" "}
                <span className="font-semibold">
                  {latestTransaction.status}
                </span>
              </p>
            )}

            {latestTransaction.block_number != null && (
              <p className="mt-1 text-sm">
                Block Number:{" "}
                <span className="font-semibold">
                  {latestTransaction.block_number}
                </span>
              </p>
            )}

          </div>

          {/* Certificate verification */}
          <h2 className="mt-8 text-xl font-bold">
            Certificate verification
          </h2>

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
              {checking
                ? "Verifying certificate..."
                : "Verify Uploaded Certificate"}
            </button>
          )}

          {DEMO_MODE && demoCertificate.url && (
            <a
              href={demoCertificate.url}
              download={
                batch.certificate_name ||
                "demo-certificate.pdf"
              }
              className="mt-4 inline-block text-sm font-semibold text-blue-800 underline"
            >
              Download locally stored certificate
            </a>
          )}

          {DEMO_MODE && demoCertificate.error && (
            <p className="mt-3 text-sm text-amber-800">
              {demoCertificate.error}
            </p>
          )}

          {chainError && (
            <p className="mt-3 text-sm text-amber-800">
              {chainError}
            </p>
          )}

          {chainRecord?.certificateHash && (
            <p className="mt-3 break-all font-mono text-xs text-slate-500">
              On-chain certificate hash:{" "}
              {chainRecord.certificateHash}
            </p>
          )}

          {verification === "verified" && (
            <p className="mt-4 rounded-lg bg-emerald-50 p-4 font-bold text-emerald-800">
              ✓ Verified — PDF hash matches the hash read from the blockchain.
            </p>
          )}

          {verification === "altered" && (
            <p className="mt-4 rounded-lg bg-red-50 p-4 font-bold text-red-800">
              Certificate Altered — the uploaded PDF hash differs from the on-chain hash.
            </p>
          )}

          {verification === "error" && (
            <p className="mt-4 rounded-lg bg-red-50 p-4 font-bold text-red-800">
              Verification Failed — {error}
            </p>
          )}

          {/* Custody history */}
          <h2 className="mt-8 text-xl font-bold">
            Custody history
          </h2>

          <div className="mt-4 grid gap-3">

            {timeline.map((item, index) => {
              const eventHash =
                item.tx_hash ||
                item.transaction_hash ||
                "";

              const eventLink =
                item.etherscan_url ||
                (eventHash
                  ? `https://sepolia.etherscan.io/tx/${eventHash}`
                  : "");

              return (
                <div
                  className="rounded-lg border border-slate-200 p-4"
                  key={
                    item.id ||
                    `${item.kind || "event"}-${index}`
                  }
                >

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <b>
                      {item.kind ||
                        item.action ||
                        item.event ||
                        "Blockchain Event"}
                    </b>

                    {item.status && (
                      <StatusBadge status={item.status} />
                    )}
                  </div>

                  <p className="mt-2 text-sm">
                    <span className="text-slate-500">
                      From:{" "}
                    </span>
                    {item.from_party ||
                      item.from_holder ||
                      item.from ||
                      "—"}
                  </p>

                  <p className="text-sm">
                    <span className="text-slate-500">
                      To:{" "}
                    </span>
                    {item.to_party ||
                      item.to_holder ||
                      item.to ||
                      "—"}
                  </p>

                  <p className="mt-2 text-xs text-slate-500">
                    {formatDate(
                      item.timestamp ||
                      item.created_at ||
                      item.createdAt
                    )}
                  </p>

                  {item.block_number != null && (
                    <p className="mt-1 text-xs text-slate-500">
                      Block Number: {item.block_number}
                    </p>
                  )}

                  {eventHash && (
                    <>
                      <p className="mt-2 break-all font-mono text-xs text-slate-600">
                        Transaction: {eventHash}
                      </p>

                     <a
  href={eventLink}
  target="_blank"
  rel="noopener noreferrer"
  className="mt-3 inline-flex items-center justify-center gap-2 rounded-lg bg-green-400 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2"
>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="17"
    height="17"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M14 3h7v7" />
    <path d="M10 14 21 3" />
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
  </svg>
  View on Etherscan
</a>
                    </>
                  )}

                </div>
              );
            })}

            {!timeline.length && (
              <p className="muted text-sm">
                No public custody history is available for this batch.
              </p>
            )}

          </div>
        </div>

        {/* QR code */}
        <aside className="card flex h-fit flex-col items-center p-6 text-center">

          <h2 className="font-bold">
            Scan batch passport
          </h2>

          <div className="mt-4 rounded-xl bg-white p-3">
            <QRCodeSVG
              value={passportUrl}
              size={180}
            />
          </div>

          <p className="muted mt-3 text-xs">
            Anyone with this QR code can view the public passport.
          </p>

        </aside>
      </div>
    </section>
  );
}
