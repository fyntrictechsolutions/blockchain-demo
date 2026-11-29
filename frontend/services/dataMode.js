export const DEMO_MODE =
  String(process.env.NEXT_PUBLIC_DEMO_MODE || "true").toLowerCase() !== "false";

export const DEMO_ADMIN_SETUP_ENABLED =
  DEMO_MODE && process.env.NODE_ENV === "development";
