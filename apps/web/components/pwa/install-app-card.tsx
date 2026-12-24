"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconCheckCircle, IconDownload } from "@/components/ui/icons";
import { LogoMark } from "@/components/ui/logo";
import { celebrate } from "@/lib/celebrate";
import { useInstallApp } from "@/lib/pwa";
import { useToast } from "@/lib/toast";

/** Account settings: install REVALANCHE as an app (button where the browser allows it, steps on iPhone / iPad). */
export function InstallAppCard() {
  const { canInstall, installed, appleMobile, install } = useInstallApp();
  const { toast } = useToast();

  const onInstall = async () => {
    const outcome = await install();
    if (outcome === "accepted") {
      celebrate();
      toast("REVALANCHE is installed. Open it from your home screen or apps list.", "success");
    }
  };

  return (
    <Card className="p-6">
      <div className="flex items-start gap-4">
        <LogoMark size={44} />
        <div className="min-w-0">
          <h2 className="font-bold text-brand-text">Install the app</h2>
          <p className="mt-1 text-sm text-brand-text-muted">Open REVALANCHE from your home screen like any other app: full screen, with its own icon.</p>
        </div>
      </div>

      <div className="mt-5">
        {installed ? (
          <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
            <IconCheckCircle size={16} /> Installed on this device.
          </p>
        ) : canInstall ? (
          <Button onClick={onInstall}>
            <IconDownload size={16} /> Install REVALANCHE
          </Button>
        ) : appleMobile ? (
          <ol className="list-decimal space-y-1 rounded-xl bg-brand-bg p-3 pl-8 text-sm text-brand-text">
            <li>
              Tap <strong>Share</strong> in Safari&apos;s toolbar.
            </li>
            <li>
              Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>.
            </li>
          </ol>
        ) : (
          <p className="rounded-xl bg-brand-bg p-3 text-sm text-brand-text-muted">
            Use the install icon in your browser&apos;s address bar (Chrome or Edge), or its menu: <strong>Install REVALANCHE</strong>. On a phone, open this site in
            Chrome and choose <strong>Add to Home screen</strong>.
          </p>
        )}
      </div>
    </Card>
  );
}
