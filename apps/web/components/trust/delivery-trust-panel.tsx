"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { can, type Certificate, type FeedbackSummary, type Opportunity } from "@edurev/types";
import { Button } from "@/components/ui/button";
import { IconCheckCircle, IconExternalLink, IconFileText, IconSend, IconShield } from "@/components/ui/icons";
import { useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { celebrate } from "@/lib/celebrate";
import { formatDate } from "@/lib/format";
import { useAction } from "@/lib/use-action";
import { useToast } from "@/lib/toast";
import { Stars } from "./stars";

// Phase 6 (docs/modules/trust.md) on a delivered project's page: the certificate (T2) and the client's feedback (T1).
// Buttons follow the same PERMISSIONS the API enforces; the delivering student is identified by the API from the token.

function Section({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="border-t border-brand-border pt-4">
      <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-text-muted">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

const inputClass = "w-full rounded-lg border border-brand-border bg-white px-3 py-2 text-sm text-brand-text focus:border-brand-blue focus:outline-none";

async function copy(text: string, toast: (m: string, t?: "success" | "error") => void, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${what} copied.`, "success");
  } catch {
    toast("Couldn't copy automatically: select the text and copy it.", "error");
  }
}

export function DeliveryTrustPanel({ opportunity, isOwner }: { opportunity: Opportunity; isOwner: boolean }) {
  const { user } = useAuth();
  const { apiFetch } = useApi();
  const { toast } = useToast();
  const { run, busy } = useAction();
  const [certificate, setCertificate] = useState<Certificate | null>(null);
  const [feedback, setFeedback] = useState<FeedbackSummary | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [freshLink, setFreshLink] = useState<string | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [reason, setReason] = useState("");

  const role = user!.role;
  const canIssue = isOwner || (role !== "STUDENT" && can(role, "CERTIFICATE_ISSUE"));
  const canRevoke = can(role, "CERTIFICATE_REVOKE");
  const canRequest = can(role, "CLIENT_FEEDBACK_REQUEST");
  const base = `/opportunities/${opportunity.id}`;

  const load = useCallback(async () => {
    try {
      const [c, f] = await Promise.all([apiFetch(`${base}/certificate`), apiFetch(`${base}/feedback`)]);
      if (c.ok) setCertificate((await c.json())?.data ?? null);
      if (f.ok) setFeedback((await f.json())?.data ?? null);
    } finally {
      setLoaded(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base]);

  useEffect(() => {
    load();
  }, [load]);

  if (!loaded) return null;

  const issue = async () => {
    const json = await run<{ data: Certificate }>("issue", `${base}/certificate`, { quiet: true });
    if (json?.data) {
      setCertificate(json.data);
      celebrate();
      toast("Certificate ready. Anyone can check it by scanning its QR code.", "success");
    }
  };
  const revoke = async () => {
    if (!certificate) return;
    const json = await run<{ data: Certificate }>("revoke", `/certificates/${certificate.code}/revoke`, { body: { reason: reason.trim() } });
    if (json?.data) {
      setCertificate(json.data);
      setRevoking(false);
      setReason("");
    }
  };
  const createLink = async () => {
    const json = await run<{ data: { path: string; summary: FeedbackSummary } }>("link", `${base}/feedback-link`, { quiet: true });
    if (json?.data) {
      setFreshLink(`${window.location.origin}${json.data.path}`);
      setFeedback(json.data.summary);
      toast("Feedback link ready. Copy it now: it's shown only once.", "success");
    }
  };
  const withdrawLink = async () => {
    const json = await run<{ data: FeedbackSummary }>("withdraw", `${base}/feedback-link`, { method: "DELETE" });
    if (json?.data) {
      setFeedback(json.data);
      setFreshLink(null);
    }
  };
  const setConsent = async (show: boolean) => {
    const json = await run<{ data: FeedbackSummary }>("consent", `${base}/feedback/consent`, { method: "PATCH", body: { showOnPortfolio: show } });
    if (json?.data) setFeedback(json.data);
  };

  const verifyUrl = certificate ? `${typeof window === "undefined" ? "" : window.location.origin}/verify/${certificate.code}` : "";
  const status = feedback?.status ?? "NONE";
  const shareText = freshLink ? `Hello! ${opportunity.client ? `Thanks for working with us on "${opportunity.project}". ` : ""}Could you rate the student's work? It takes a minute: ${freshLink}` : "";

  return (
    <>
      {/* ---------------- T2: certificate ---------------- */}
      <Section icon={<IconShield size={13} />} title="Certificate">
        {!certificate ? (
          canIssue ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button disabled={busy === "issue"} onClick={issue}>
                <IconFileText size={15} /> {isOwner ? "Get my certificate" : "Issue certificate"}
              </Button>
              <p className="text-xs text-brand-text-muted">A certificate with a QR code anyone can scan to check this delivery. No money or grades on it.</p>
            </div>
          ) : (
            <p className="text-sm text-brand-text-muted">No certificate issued yet.</p>
          )
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="num rounded-lg bg-brand-bg px-2.5 py-1 text-sm font-bold text-brand-text ring-1 ring-brand-border">{certificate.code}</span>
              {certificate.revokedAt ? (
                <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 ring-1 ring-rose-200">Revoked {formatDate(certificate.revokedAt)}</span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-200">
                  <IconCheckCircle size={12} /> Valid
                </span>
              )}
              <span className="text-xs text-brand-text-muted">issued {formatDate(certificate.issuedAt)}</span>
            </div>
            {certificate.revokedAt && certificate.revokeReason && (
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">
                Reason (staff and the student only): {certificate.revokeReason}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <a className="inline-flex items-center gap-1.5 rounded-lg bg-brand-orange px-3.5 py-2 text-sm font-bold text-brand-text shadow-sm transition hover:bg-brand-orange-hover" href={`/certificate/${certificate.code}`} rel="noopener" target="_blank">
                <IconFileText size={15} /> View / download
              </a>
              <Button onClick={() => copy(verifyUrl, toast, "Verify link")} variant="secondary">
                Copy verify link
              </Button>
              <a className="inline-flex items-center gap-1 px-2 text-xs font-bold text-brand-blue hover:underline" href={`/verify/${certificate.code}`} rel="noopener" target="_blank">
                Open verify page <IconExternalLink size={12} />
              </a>
            </div>
            {canRevoke && !certificate.revokedAt && (
              <div>
                {!revoking ? (
                  <button className="text-xs font-bold text-rose-700 hover:underline" onClick={() => setRevoking(true)} type="button">
                    Revoke this certificate…
                  </button>
                ) : (
                  <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50/60 p-3">
                    <label className="text-xs font-bold text-rose-900" htmlFor="revoke-reason">
                      Why? The student is told; the public page only says “Revoked”.
                    </label>
                    <input className={inputClass} id="revoke-reason" maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="e.g. The client reported the work wasn't the student's own" value={reason} />
                    <div className="flex gap-2">
                      <Button disabled={busy === "revoke" || reason.trim().length < 5} onClick={revoke} variant="destructive">
                        Revoke
                      </Button>
                      <Button onClick={() => setRevoking(false)} variant="ghost">
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Section>

      {/* ---------------- T1: client feedback ---------------- */}
      <Section icon={<IconSend size={13} />} title="Client feedback">
        {status === "SUBMITTED" && feedback?.feedback ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-brand-border bg-brand-bg p-4">
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-brand-text-muted">
                <span className="flex items-center gap-2">
                  Quality <Stars label="Quality" value={feedback.feedback.quality} />
                </span>
                <span className="flex items-center gap-2">
                  Communication <Stars label="Communication" value={feedback.feedback.communication} />
                </span>
              </div>
              {feedback.feedback.comment && <blockquote className="mt-3 border-l-2 border-brand-orange pl-3 text-sm italic text-brand-text">“{feedback.feedback.comment}”</blockquote>}
              <p className="mt-2 text-xs text-brand-text-muted">
                {feedback.feedback.reviewerName}
                {feedback.feedback.reviewerRole ? `, ${feedback.feedback.reviewerRole}` : ""} · {formatDate(feedback.feedback.submittedAt)}
              </p>
            </div>
            {isOwner ? (
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-brand-border p-3">
                <span>
                  <span className="block text-sm font-bold text-brand-text">Show on my portfolio</span>
                  <span className="block text-xs text-brand-text-muted">Off until you choose. You can change this any time.</span>
                </span>
                <input checked={feedback.showOnPortfolio} className="h-5 w-5 accent-[#F2A65A]" disabled={busy === "consent"} onChange={(e) => setConsent(e.target.checked)} type="checkbox" />
              </label>
            ) : (
              <p className="text-xs text-brand-text-muted">{feedback.showOnPortfolio ? "The student shows this on their portfolio." : "Only staff and the student see this (the student hasn't put it on their portfolio)."}</p>
            )}
          </div>
        ) : canRequest ? (
          <div className="space-y-3">
            {freshLink ? (
              <div className="space-y-2 rounded-xl border border-brand-orange-border bg-brand-orange-light p-3">
                <p className="text-xs font-bold text-brand-text">Send this to the client. It's shown only once, works once, and expires {feedback?.expiresAt ? formatDate(feedback.expiresAt) : "in 30 days"}.</p>
                <input aria-label="Client feedback link" className={`${inputClass} num text-xs`} onFocus={(e) => e.currentTarget.select()} readOnly value={freshLink} />
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => copy(freshLink, toast, "Link")}>Copy link</Button>
                  <a className="inline-flex items-center gap-1 rounded-lg border border-brand-border bg-white px-3.5 py-2 text-sm font-semibold text-brand-text hover:bg-brand-bg" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} rel="noopener noreferrer" target="_blank">
                    WhatsApp
                  </a>
                  <a className="inline-flex items-center gap-1 rounded-lg border border-brand-border bg-white px-3.5 py-2 text-sm font-semibold text-brand-text hover:bg-brand-bg" href={`mailto:?subject=${encodeURIComponent(`Feedback on "${opportunity.project}"`)}&body=${encodeURIComponent(shareText)}`}>
                    Email
                  </a>
                </div>
              </div>
            ) : (
              <p className="text-sm text-brand-text-muted">
                {status === "PENDING" && feedback?.expiresAt
                  ? `A link is out (sent by ${feedback.createdBy ?? "staff"}, expires ${formatDate(feedback.expiresAt)}). Waiting for the client.`
                  : status === "EXPIRED"
                    ? "The last link expired without an answer."
                    : status === "REVOKED"
                      ? "The last link was withdrawn."
                      : "Ask the client to rate this delivery: you get a one-time link to send them (no account needed)."}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy === "link"} onClick={createLink} variant={status === "PENDING" ? "secondary" : "primary"}>
                <IconSend size={15} /> {status === "NONE" ? "Get client feedback link" : "Create a new link"}
              </Button>
              {status === "PENDING" && (
                <Button disabled={busy === "withdraw"} onClick={withdrawLink} variant="ghost">
                  Withdraw link
                </Button>
              )}
            </div>
            {status === "PENDING" && !freshLink && <p className="text-[11px] text-brand-text-muted">A new link stops the old one from working.</p>}
          </div>
        ) : (
          <p className="text-sm text-brand-text-muted">
            {status === "PENDING" ? "Staff asked the client for feedback. It appears here when they answer." : isOwner ? "Your coordinator can ask the client to rate this work. It appears here when they answer." : "No client feedback yet."}
          </p>
        )}
      </Section>
    </>
  );
}
