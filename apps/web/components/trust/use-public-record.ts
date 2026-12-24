"use client";

import { useCallback, useEffect, useState } from "react";
import { useApi } from "@/lib/api";

export interface PublicRecord<T> {
  status: "loading" | "ok" | "not-found" | "closed" | "busy" | "error";
  data: T | null;
  /** The server's message (safe: these endpoints never return internals). */
  message: string | null;
  /** e.g. FEEDBACK_ALREADY_SENT, for the matching screen. */
  code: string | null;
  retry: () => void;
}

/**
 * Loads a public trust record (/verify/:code, /feedback/:token). Unlike useResource it keeps the server's status and
 * message, because "not found", "already sent" and "expired" each get their own screen. Doc: docs/modules/trust.md
 */
export function usePublicRecord<T>(path: string): PublicRecord<T> {
  const { apiFetch } = useApi();
  const [state, setState] = useState<Omit<PublicRecord<T>, "retry">>({ status: "loading", data: null, message: null, code: null });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading", data: null, message: null, code: null });
    apiFetch(path)
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (cancelled) return;
        if (res.ok) return setState({ status: "ok", data: (json?.data ?? null) as T, message: null, code: null });
        const status = res.status === 404 ? "not-found" : res.status === 410 ? "closed" : res.status === 429 ? "busy" : "error";
        setState({ status, data: null, message: res.status >= 500 ? "The server couldn't answer. Please try again in a minute." : (json?.message ?? null), code: json?.code ?? null });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error", data: null, message: "Couldn't reach the server. Check your connection and try again.", code: null });
      });
    return () => {
      cancelled = true;
    };
    // apiFetch is recreated each render; re-run only when the path or an explicit retry changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, version]);

  const retry = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, retry };
}
