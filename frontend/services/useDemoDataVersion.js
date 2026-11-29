"use client";

import { useSyncExternalStore } from "react";
import {
  getDemoRevision,
  subscribeDemoData,
} from "./demoDataService";

export default function useDemoDataVersion() {
  return useSyncExternalStore(
    subscribeDemoData,
    getDemoRevision,
    () => 0,
  );
}
