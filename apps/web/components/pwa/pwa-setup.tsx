"use client";

import { usePwaSetup } from "@/lib/pwa";

/** Root layout: service worker + install prompt (docs/modules/pwa.md). Renders nothing. */
export function PwaSetup() {
  usePwaSetup();
  return null;
}
