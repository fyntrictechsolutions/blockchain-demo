export default function StatusBadge({ status }) {
  const value = String(status || "pending").toLowerCase();
  const styles =
    [
      "confirmed",
      "verified",
      "delivered",
      "delivered_demo",
      "paid",
      "completed",
      "complete",
      "success",
      "successful",
      "finalized",
    ].includes(value)
      ? "bg-emerald-100 text-emerald-800"
      : ["failed", "altered", "error", "rejected"].includes(value)
        ? "bg-red-100 text-red-800"
        : ["cancelled", "canceled"].includes(value)
          ? "bg-slate-100 text-slate-700"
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
