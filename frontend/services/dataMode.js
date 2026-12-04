export const DEMO_MODE =
  String(process.env.NEXT_PUBLIC_DEMO_MODE || "false").toLowerCase() === "true";
