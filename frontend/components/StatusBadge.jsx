export default function StatusBadge({ status }) {
  const value = String(status || "pending").toLowerCase();
  const styles =
    value === "confirmed" ||
    value === "verified" ||
    value === "delivered"
      ? "bg-emerald-100 text-emerald-800"
      : value === "cancelled" || value === "canceled"
        ? "bg-slate-100 text-slate-700"
      : value === "failed" || value === "altered"
        ? "bg-red-100 text-red-800"
        : "bg-amber-100 text-amber-800";
  const label = value === "altered" ? "Certificate altered" : value;

  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-xs font-bold capitalize ${styles}`}
    >
      {label}
    </span>
  );
}
