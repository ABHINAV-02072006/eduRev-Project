"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { normalizeCertificateCode, type CertificateVerification } from "@edurev/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TierBadge } from "@/components/ui/tier-badge";
import { IconAlertTriangle, IconCheckCircle, IconFileText, IconShield } from "@/components/ui/icons";
import { formatDate } from "@/lib/format";
import { PublicFrame } from "./public-frame";
import { usePublicRecord } from "./use-public-record";

// T2 (docs/modules/trust.md): the public verify pages. Anyone with a certificate (a recruiter, an examiner) scans its
// QR code or types its code and sees what the institution's database says, live. No sign-in, no private data.

/** /verify: type a code. */
export function VerifyLookupScreen() {
  return (
    <PublicFrame>
      <div className="mt-6 text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#EFF6FC] text-[#3978B8] ring-1 ring-[#C2DCF2]">
          <IconShield size={26} />
        </span>
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight">Verify a certificate</h1>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#666D7A]">
          Every REVALANCHE delivery certificate has a QR code and a code like <span className="num font-bold text-[#30343B]">RV-7K2M-Q9XD-4PTA</span>. Scan the QR code
          with your phone camera, or type the code here.
        </p>
      </div>
      <div className="mt-8 rounded-2xl border border-[#E6E6E6] bg-white p-6 shadow-card">
        <CodeForm />
      </div>
    </PublicFrame>
  );
}

function CodeForm({ initial = "" }: { initial?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const code = normalizeCertificateCode(value);
    if (!code) {
      setError("That doesn't look like a certificate code. It has 12 letters and numbers after RV-, for example RV-7K2M-Q9XD-4PTA.");
      return;
    }
    router.push(`/verify/${code}`);
  };

  return (
    <form className="space-y-3" noValidate onSubmit={submit}>
      <label className="block text-sm font-bold text-[#30343B]" htmlFor="certificate-code">
        Certificate code
      </label>
      <input
        aria-describedby={error ? "certificate-code-error" : undefined}
        aria-invalid={Boolean(error)}
        autoCapitalize="characters"
        autoComplete="off"
        className="num w-full rounded-xl border border-[#E6E6E6] bg-[#F7F7F6] px-4 py-3 text-lg font-bold tracking-wider text-[#30343B] outline-none transition placeholder:font-normal placeholder:tracking-normal placeholder:text-[#8C93A0] focus:border-[#3978B8] focus:bg-white focus:ring-2 focus:ring-[#C2DCF2]"
        id="certificate-code"
        onChange={(e) => {
          setValue(e.target.value);
          setError(null);
        }}
        placeholder="RV-XXXX-XXXX-XXXX"
        spellCheck={false}
        value={value}
      />
      {error && (
        <p className="text-sm text-rose-700" id="certificate-code-error" role="alert">
          {error}
        </p>
      )}
      <Button className="w-full py-2.5" type="submit">
        Check certificate
      </Button>
    </form>
  );
}

/** /verify/[code]: the live answer from the database. */
export function VerifyResultScreen({ code }: { code: string }) {
  const record = usePublicRecord<CertificateVerification>(`/verify/${encodeURIComponent(code)}`);

  if (record.status === "loading") {
    return (
      <PublicFrame>
        <div className="mt-6 space-y-4 rounded-2xl border border-[#E6E6E6] bg-white p-6">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-24 w-full" />
        </div>
      </PublicFrame>
    );
  }

  if (record.status !== "ok" || !record.data) {
    const notFound = record.status === "not-found";
    return (
      <PublicFrame>
        <div className="mt-6 rounded-2xl border border-[#E6E6E6] bg-white p-6 shadow-card" role="alert">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-rose-50 text-rose-700 ring-1 ring-rose-200">
              <IconAlertTriangle size={22} />
            </span>
            <div>
              <h1 className="text-xl font-extrabold">{notFound ? "Not a valid certificate" : "Couldn't check right now"}</h1>
              <p className="mt-1 text-sm leading-6 text-[#666D7A]">
                {notFound
                  ? "No REVALANCHE certificate has this code. The code may be mistyped, or the document isn't genuine."
                  : (record.message ?? "Please try again in a minute.")}
              </p>
            </div>
          </div>
          {notFound ? (
            <div className="mt-6 border-t border-[#E6E6E6] pt-5">
              <CodeForm initial={code} />
            </div>
          ) : (
            <Button className="mt-5" onClick={record.retry} variant="secondary">
              Try again
            </Button>
          )}
        </div>
      </PublicFrame>
    );
  }

  const cert = record.data;
  const valid = cert.status === "VALID";
  return (
    <PublicFrame>
      <article className="mt-6 overflow-hidden rounded-2xl border border-[#E6E6E6] bg-white shadow-card">
        <div className={`flex items-center gap-3 px-6 py-5 ${valid ? "bg-emerald-50" : "bg-rose-50"}`} role="status">
          <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-full ${valid ? "bg-emerald-600 text-white" : "bg-rose-600 text-white"}`}>
            {valid ? <IconCheckCircle size={26} /> : <IconAlertTriangle size={24} />}
          </span>
          <div>
            <h1 className={`text-xl font-extrabold ${valid ? "text-emerald-900" : "text-rose-900"}`}>{valid ? "Verified" : "Revoked: no longer valid"}</h1>
            <p className={`text-sm ${valid ? "text-emerald-800" : "text-rose-800"}`}>
              {valid
                ? `This certificate was issued by ${cert.issuer} and is valid.`
                : `${cert.issuer} revoked this certificate${cert.revokedAt ? ` on ${formatDate(cert.revokedAt)}` : ""}. Don't rely on it.`}
            </p>
          </div>
        </div>

        <div className={`space-y-5 px-6 py-6 ${valid ? "" : "opacity-70"}`}>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#666D7A]">Delivered by</p>
            <p className="mt-0.5 text-2xl font-extrabold tracking-tight">{cert.studentName}</p>
          </div>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Fact label="Project">{cert.projectTitle}</Fact>
            <Fact label="Client">{[cert.client, cert.category].filter(Boolean).join(" · ") || "Not named"}</Fact>
            <Fact label="Delivered">
              {formatDate(cert.deliveredAt)}{" "}
              <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${cert.onTime ? "bg-emerald-50 text-emerald-800" : "bg-[#FEF6EE] text-[#C27803]"}`}>
                {cert.onTime ? "On time" : "Late"}
              </span>
            </Fact>
            <Fact label="Tier when issued">
              <TierBadge tier={cert.tierAtIssue} />
            </Fact>
          </dl>
          {cert.skills.length > 0 && (
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#666D7A]">Skills used</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {cert.skills.map((s) => (
                  <span className="rounded-md bg-[#EFF6FC] px-2 py-0.5 text-xs font-semibold text-[#204D7D]" key={s}>
                    {s}
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6E6E6] pt-4 text-xs text-[#666D7A]">
            <span>
              Code <span className="num font-bold text-[#30343B]">{cert.code}</span> · issued {formatDate(cert.issuedAt)}
            </span>
            <Link className="inline-flex items-center gap-1 font-bold text-[#3978B8] hover:underline" href={`/certificate/${cert.code}`}>
              <IconFileText size={14} /> View the certificate
            </Link>
          </div>
        </div>
      </article>
      <p className="mt-5 text-center text-xs text-[#666D7A]">
        This page reads the institution&apos;s records live, so an edited copy of the certificate can&apos;t change it.{" "}
        <Link className="font-bold text-[#3978B8] hover:underline" href="/verify">
          Check another code
        </Link>
      </p>
    </PublicFrame>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-bold uppercase tracking-wider text-[#666D7A]">{label}</dt>
      <dd className="mt-1 text-sm font-semibold text-[#30343B]">{children}</dd>
    </div>
  );
}
