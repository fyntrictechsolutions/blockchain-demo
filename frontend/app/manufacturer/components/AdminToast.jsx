"use client";

import { CircleAlert, CircleCheck, Info, X } from "lucide-react";

const toastStyles = {
  success: {
    container: "border-green-200 bg-green-50 text-green-900",
    icon: CircleCheck,
  },
  error: {
    container: "border-red-200 bg-red-50 text-red-900",
    icon: CircleAlert,
  },
  warning: {
    container: "border-amber-200 bg-amber-50 text-amber-900",
    icon: CircleAlert,
  },
  info: {
    container: "border-blue-200 bg-blue-50 text-blue-900",
    icon: Info,
  },
};

export default function AdminToast({ message, type = "info", onDismiss }) {
  if (!message) return null;

  const style = toastStyles[type] || toastStyles.info;
  const Icon = style.icon;

  return (
    <div
      role={type === "error" ? "alert" : "status"}
      aria-live={type === "error" ? "assertive" : "polite"}
      className={`fixed right-4 top-20 z-[70] flex w-[calc(100%-2rem)] max-w-md items-start gap-3 rounded-xl border p-4 shadow-lg ${style.container}`}
    >
      <Icon className="mt-0.5 shrink-0" size={19} />
      <p className="flex-1 text-sm font-medium">{message}</p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="rounded p-1 hover:bg-black/5"
      >
        <X size={17} />
      </button>
    </div>
  );
}
