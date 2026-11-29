
"use client";

import { useSyncExternalStore } from "react";
import {
  getAuthSnapshot,
  getAuthStateFromSnapshot,
  subscribeAuthChanges,
} from "./authService";

const SERVER_SNAPSHOT = "";

export default function useAuth() {
  const snapshot = useSyncExternalStore(
    subscribeAuthChanges,
    getAuthSnapshot,
    () => SERVER_SNAPSHOT
  );

  const auth = getAuthStateFromSnapshot(snapshot);

  return {
    ...auth,
    ready: snapshot !== SERVER_SNAPSHOT,
  };
}
