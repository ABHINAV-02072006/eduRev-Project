"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { TIER_INFO, type CertificateVerification } from "@edurev/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { IconDownload, IconShield } from "@/components/ui/icons";
import { LogoMark } from "@/components/ui/logo";
import { formatDate } from "@/lib/format";
import { PublicFrame } from "./public-frame";
import { QrCode } from "./qr-code";
import { usePublicRecord } from "./use-public-record";

// T2 (docs/modules/trust.md): the delivery certificate, A4 landscape. "Download PDF" is the browser's own Save as PDF
// (no PDF library, nothing uploaded anywhere). The QR code opens /verify/<code>, which reads the database live, so an
// edited copy of this page can't fool anyone who scans it. Revoked certificates print with a REVOKED watermark.

export function CertificateScreen({ code }: { code: string }) {
  const record = usePublicRecord<CertificateVerification>(`/verify/${encodeURIComponent(code)}`);
  // The verify link uses the site's own address (localhost, Vercel, or a custom domain): read after the first render
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);

  if (record.status === "loading") {
    return (
      <PublicFrame wide>
        <Skeleton className="mt-6 aspect-[297/210] w-full rounded-2xl" />
      </PublicFrame>
    );
  }
  if (record.status !== "ok" || !record.data) {
    return (
      <PublicFrame>
        <div className="mt-6 rounded-2xl border border-[#E6E6E6] bg-white p-6 text-center shadow-card" role="alert">
          <h1 className="text-xl font-extrabold">{record.status === "not-found" ? "Certificate not found" : "Couldn't load the certificate"}</h1>
          <p className="mt-2 text-sm text-[#666D7A]">{record.status === "not-found" ? "No certificate has this code." : (record.message ?? "Please try again in a minute.")}</p>
          <Link className="mt-5 inline-block text-sm font-bold text-[#3978B8] hover:underline" href="/verify">
            Verify a code
          </Link>
        </div>
      </PublicFrame>
    );
  }

  const cert = record.data;
  const revoked = cert.status === "REVOKED";
  const verifyUrl = `${origin}/verify/${cert.code}`;

  return (
    <div className="min-h-screen bg-[#F7F7F6] px-4 py-6 print:bg-white print:p-0">
      {/* One page, landscape, no browser margins; only the certificate prints */}
      <style>{`@page { size: A4 landscape; margin: 0; } @media print { html, body { background: #fff !important; } }`}</style>

      <div className="mx-auto mb-4 flex max-w-[1040px] flex-wrap items-center justify-between gap-3 print:hidden">
        <Link className="text-sm font-bold text-[#3978B8] hover:underline" href={`/verify/${cert.code}`}>
          ← Verification page
        </Link>
        <div className="flex items-center gap-2">
          <span className="hidden text-xs text-[#666D7A] sm:inline">In the print dialog choose “Save as PDF”.</span>
          <Button onClick={() => window.print()}>
            <IconDownload size={16} /> Download PDF
          </Button>
        </div>
      </div>

      <article
        aria-label={`Certificate of delivery for ${cert.studentName}`}
        className="relative mx-auto aspect-[297/210] w-full max-w-[1040px] overflow-hidden bg-white text-[#30343B] shadow-[0_20px_60px_rgba(48,52,59,0.15)] print:aspect-auto print:h-[210mm] print:w-[297mm] print:max-w-none print:shadow-none"
      >
        {/* Frame */}
        <div className="absolute inset-0 border-[10px] border-[#30343B]" />
        <div className="absolute inset-[18px] border border-[#FBD7B3]" />
        <div className="absolute inset-x-[10px] top-[10px] h-[6px] bg-gradient-to-r from-[#F2A65A] via-[#E59443] to-[#3978B8]" />

        {revoked && (
          <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
            <span className="-rotate-[18deg] rounded-xl border-[6px] border-rose-600/70 px-10 py-3 text-[min(9vw,96px)] font-black tracking-[0.2em] text-rose-600/60 print:text-[96px]">
              REVOKED
            </span>
          </div>
        )}

        <div className="relative flex h-full flex-col px-[7%] pb-[5%] pt-[5.5%]">
          <header className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <LogoMark size={46} />
              <div className="leading-tight">
                <p className="text-lg font-extrabold tracking-wide">REVALANCHE</p>
                <p className="text-[11px] font-semibold text-[#666D7A]">{cert.issuer}</p>
              </div>
            </div>
            <p className="num text-right text-[11px] font-bold tracking-widest text-[#C27803]">
              CERTIFICATE NO.
              <br />
              <span className="text-sm text-[#30343B]">{cert.code}</span>
            </p>
          </header>

          <div className="mt-[4%] text-center">
            <p className="text-[13px] font-bold uppercase tracking-[0.35em] text-[#3978B8]">Certificate of delivery</p>
            <p className="mt-[2.5%] text-sm text-[#666D7A]">This certifies that</p>
            <h1 className="mt-1 font-serif text-[clamp(28px,4.4vw,48px)] font-bold italic leading-tight text-[#30343B] print:text-[48px]">{cert.studentName}</h1>
            <div className="mx-auto mt-2 h-px w-2/5 bg-[#F2A65A]" />
            <p className="mx-auto mt-[2%] max-w-[80%] text-[15px] leading-7 text-[#30343B]">
              delivered the client project <strong>“{cert.projectTitle}”</strong>
              {cert.client ? (
                <>
                  {" "}
                  for <strong>{cert.client}</strong>
                </>
              ) : null}
              , accepted by the institution on <strong>{formatDate(cert.deliveredAt)}</strong>
              {cert.onTime ? ", on time" : ""}.
            </p>
            {cert.skills.length > 0 && <p className="mt-2 text-xs text-[#666D7A]">Skills: {cert.skills.join(" · ")}</p>}
          </div>

          <footer className="mt-auto flex items-end justify-between gap-6">
            <div className="grid grid-cols-2 gap-x-10 gap-y-2 text-xs">
              <Detail label="Delivered">{formatDate(cert.deliveredAt)}</Detail>
              <Detail label="Timeliness">{cert.onTime ? "On time" : "Delivered late"}</Detail>
              <Detail label="Tier when issued">
                {TIER_INFO[cert.tierAtIssue].name} (Tier {TIER_INFO[cert.tierAtIssue].rank})
              </Detail>
              <Detail label="Issued">{formatDate(cert.issuedAt)}</Detail>
            </div>
            <div className="flex items-end gap-3">
              <div className="max-w-[210px] text-right text-[10.5px] leading-snug text-[#666D7A]">
                <p className="flex items-center justify-end gap-1 font-bold text-[#30343B]">
                  <IconShield size={12} /> Scan to verify
                </p>
                <p className="mt-0.5">Or open {origin ? `${origin.replace(/^https?:\/\//, "")}/verify` : "the verify page"} and enter the certificate number.</p>
              </div>
              {origin && <QrCode label={`Verify certificate ${cert.code}`} size={104} value={verifyUrl} />}
            </div>
          </footer>
        </div>
      </article>

      <p className="mx-auto mt-4 max-w-[1040px] text-center text-xs text-[#666D7A] print:hidden">
        No earnings, grades or contact details appear on certificates. {revoked ? "This certificate was revoked and is no longer valid." : ""}
      </p>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C93A0]">{label}</p>
      <p className="font-semibold text-[#30343B]">{children}</p>
    </div>
  );
}
