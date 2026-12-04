import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { API_BASE } from "./api";

const passportAbi = [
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

export async function readPassportBatch(batchCode) {
  const { address, client } = createBlockchainClient();
  const record = await client.readContract({
    address,
    abi: passportAbi,
    functionName: "getBatch",
    args: [batchCode],
  });
  return getOnchainValues(record);
}

async function hashPdf(blob) {
  if (blob.size === 0 || blob.size > 10 * 1024 * 1024) {
    throw new Error(
      "The uploaded certificate must be non-empty and no larger than 10 MB.",
    );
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

export async function verifyPassportCertificate(batchCode, certificateUrl) {
  if (!certificateUrl) {
    throw new Error("The public passport API did not provide a certificate PDF URL.");
  }

  const url = new URL(certificateUrl, `${API_BASE}/`);
  const pdfResponse = await fetch(url);
  if (!pdfResponse.ok) {
    throw new Error(
      `Unable to fetch the uploaded certificate (${pdfResponse.status}).`,
    );
  }

  const localHash = await hashPdf(await pdfResponse.blob());
  const record = await readPassportBatch(batchCode);
  if (
    typeof record.certificateHash !== "string" ||
    !/^0x[0-9a-f]{64}$/i.test(record.certificateHash)
  ) {
    throw new Error("The smart contract returned no valid certificate hash.");
  }

  return {
    record,
    status:
      localHash.toLowerCase() === record.certificateHash.toLowerCase()
        ? "verified"
        : "altered",
  };
}
