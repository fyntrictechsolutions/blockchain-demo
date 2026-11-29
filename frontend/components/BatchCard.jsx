import Link from "next/link";
import StatusBadge from "./StatusBadge";

export default function BatchCard({ batch }) {
  return (
    <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-bold">{batch.batchCode}</h3>
          <StatusBadge status={batch.txStatus || "pending"} />
        </div>
        <p className="muted mt-1 text-sm">
          Grade: {batch.grade || "—"} · Quantity: {batch.quantity} tonnes
        </p>
      </div>
      <Link
        className="btn-secondary text-sm"
        href={`/passport/${encodeURIComponent(batch.batchCode)}`}
      >
        View passport
      </Link>
    </div>
  );
}
