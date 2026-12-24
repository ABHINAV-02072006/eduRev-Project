"use client";

import { useEffect, useSyncExternalStore } from "react";

// Installable app (docs/modules/pwa.md). Chrome, Edge and Android fire `beforeinstallprompt` once per page load when the
// app can be installed; we keep it so an "Install app" button can show the browser's own install dialog later.
// iPhone / iPad Safari has no such event: there the user adds it with Share → Add to Home Screen.

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: InstallPromptEvent | null = null;
let installedNow = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function isAppleMobile(): boolean {
  if (typeof navigator === "undefined") return false;
  // iPadOS reports itself as a Mac with touch
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** Mounted once (root layout): registers the service worker in production and keeps the install prompt. */
export function usePwaSetup(): void {
  useEffect(() => {
    // Development: no worker, so hot reload never fights a cached page
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    const onPrompt = (event: Event) => {
      event.preventDefault(); // show our own button instead of the mini-infobar
      deferred = event as InstallPromptEvent;
      emit();
    };
    const onInstalled = () => {
      deferred = null;
      installedNow = true;
      emit();
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
}

export interface InstallState {
  /** The browser offered installation: `install()` opens its dialog. */
  canInstall: boolean;
  /** Already running as the installed app, or installed during this visit. */
  installed: boolean;
  /** iPhone / iPad: show the Share → Add to Home Screen steps instead of a button. */
  appleMobile: boolean;
  install: () => Promise<"accepted" | "dismissed" | "unavailable">;
}

export function useInstallApp(): InstallState {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => `${deferred ? 1 : 0}${installedNow || isStandalone() ? 1 : 0}${isAppleMobile() ? 1 : 0}`,
    () => "000"
  );
  return {
    canInstall: snapshot[0] === "1",
    installed: snapshot[1] === "1",
    appleMobile: snapshot[2] === "1",
    install: async () => {
      if (!deferred) return "unavailable";
      const event = deferred;
      deferred = null; // the browser allows one prompt per event
      emit();
      await event.prompt();
      const { outcome } = await event.userChoice;
      return outcome;
    },
  };
}
