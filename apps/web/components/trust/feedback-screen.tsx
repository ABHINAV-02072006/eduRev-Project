"use client";

import { useState, type FormEvent } from "react";
import { FEEDBACK_COMMENT_MAX, FEEDBACK_NAME_MAX, validateClientFeedback, type PublicFeedbackRequest } from "@edurev/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { IconAlertTriangle, IconBriefcase, IconCheckCircle, IconClock } from "@/components/ui/icons";
import { useApi } from "@/lib/api";
import { celebrate } from "@/lib/celebrate";
import { formatDate } from "@/lib/format";
import { PublicFrame } from "./public-frame";
import { StarInput } from "./stars";
import { usePublicRecord } from "./use-public-record";

// T1 (docs/modules/trust.md): the client's one-time feedback page. No sign-in: the long random link is the key. It
// works once; afterwards (or when expired or withdrawn) it says so plainly.

const field =
  "mt-1.5 w-full rounded-xl border border-[#E6E6E6] bg-[#F7F7F6] px-4 py-2.5 text-sm text-[#30343B] outline-none transition focus:border-[#3978B8] focus:bg-white focus:ring-2 focus:ring-[#C2DCF2]";

export function FeedbackScreen({ token }: { token: string }) {
  const record = usePublicRecord<PublicFeedbackRequest>(`/feedback/${encodeURIComponent(token)}`);
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <Message icon={<IconCheckCircle size={26} />} title="Thank you!" tone="good">
        Your feedback was sent to the institution. It helps the student and helps us place the right people on future work. You can close this page.
      </Message>
    );
  }
  if (record.status === "loading") {
    return (
      <PublicFrame>
        <div className="mt-6 space-y-4 rounded-2xl border border-[#E6E6E6] bg-white p-6">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      </PublicFrame>
    );
  }
  if (record.status === "closed") {
    const done = record.code === "FEEDBACK_ALREADY_SENT";
    return (
      <Message icon={done ? <IconCheckCircle size={26} /> : <IconClock size={24} />} title={done ? "Feedback already received" : record.code === "FEEDBACK_LINK_EXPIRED" ? "This link has expired" : "This link was withdrawn"} tone={done ? "good" : "warn"}>
        {record.message}
      </Message>
    );
  }
  if (record.status !== "ok" || !record.data) {
    return (
      <Message icon={<IconAlertTriangle size={24} />} title={record.status === "not-found" ? "This link isn't valid" : "Couldn't open this link"} tone="bad">
        {record.status === "not-found" ? "Check that you opened the whole link from the message you received. If it still doesn't work, ask the institution for a new one." : record.message}
        {record.status !== "not-found" && (
          <div className="mt-5">
            <Button onClick={record.retry} variant="secondary">
              Try again
            </Button>
          </div>
        )}
      </Message>
    );
  }

  return <FeedbackForm onSent={() => setSent(true)} request={record.data} token={token} />;
}

function FeedbackForm({ request, token, onSent }: { request: PublicFeedbackRequest; token: string; onSent: () => void }) {
  const { apiFetch } = useApi();
  const [quality, setQuality] = useState(0);
  const [communication, setCommunication] = useState(0);
  const [comment, setComment] = useState("");
  const [reviewerName, setReviewerName] = useState("");
  const [reviewerRole, setReviewerRole] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const body = { quality, communication, comment, reviewerName, reviewerRole };
    const checked = validateClientFeedback(body);
    if (!checked.ok) {
      setError(checked.message);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(`/feedback/${encodeURIComponent(token)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.message ?? "Couldn't send your feedback. Please try again.");
        return;
      }
      celebrate();
      onSent();
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicFrame>
      <div className="mt-4">
        <p className="text-xs font-bold uppercase tracking-wider text-[#C27803]">Client feedback · {request.issuer}</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">How did the work go?</h1>
        <p className="mt-2 text-sm leading-6 text-[#666D7A]">
          <strong className="text-[#30343B]">{request.studentName}</strong> delivered this project through our institution. Two quick ratings and an optional comment: it
          takes a minute.
        </p>
      </div>

      <div className="mt-5 flex items-center gap-3 rounded-2xl border border-[#E6E6E6] bg-white p-4">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#FEF6EE] text-[#C27803] ring-1 ring-[#FBD7B3]">
          <IconBriefcase size={18} />
        </span>
        <div className="min-w-0">
          <p className="truncate font-bold">{request.projectTitle}</p>
          <p className="text-xs text-[#666D7A]">{[request.client, request.deliveredAt ? `delivered ${formatDate(request.deliveredAt)}` : null].filter(Boolean).join(" · ")}</p>
        </div>
      </div>

      <form className="mt-5 space-y-6 rounded-2xl border border-[#E6E6E6] bg-white p-6 shadow-card" noValidate onSubmit={submit}>
        <StarInput label="Quality of the work" onChange={setQuality} value={quality} />
        <StarInput label="Communication and reliability" onChange={setCommunication} value={communication} />
        <div>
          <label className="text-sm font-bold" htmlFor="fb-comment">
            Anything you'd like to add? <span className="font-normal text-[#8C93A0]">(optional)</span>
          </label>
          <textarea className={`${field} min-h-28`} id="fb-comment" maxLength={FEEDBACK_COMMENT_MAX} onChange={(e) => setComment(e.target.value)} placeholder="What went well, and what could be better?" value={comment} />
          <p className="mt-1 text-right text-[11px] text-[#8C93A0]">
            {comment.length}/{FEEDBACK_COMMENT_MAX}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="text-sm font-bold" htmlFor="fb-name">
              Your name
            </label>
            <input autoComplete="name" className={field} id="fb-name" maxLength={FEEDBACK_NAME_MAX} onChange={(e) => setReviewerName(e.target.value)} value={reviewerName} />
          </div>
          <div>
            <label className="text-sm font-bold" htmlFor="fb-role">
              Your role <span className="font-normal text-[#8C93A0]">(optional)</span>
            </label>
            <input autoComplete="organization-title" className={field} id="fb-role" maxLength={FEEDBACK_NAME_MAX} onChange={(e) => setReviewerRole(e.target.value)} placeholder="e.g. Product lead" value={reviewerRole} />
          </div>
        </div>
        {error && (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">
            {error}
          </p>
        )}
        <div className="space-y-2">
          <Button className="w-full py-2.5" disabled={busy} type="submit">
            {busy ? "Sending…" : "Send feedback"}
          </Button>
          <p className="text-center text-[11px] leading-5 text-[#8C93A0]">
            The link works once and expires on {formatDate(request.expiresAt)}. The student may choose to show your ratings, comment, name and role on their portfolio.
          </p>
        </div>
      </form>
    </PublicFrame>
  );
}

function Message({ icon, title, tone, children }: { icon: React.ReactNode; title: string; tone: "good" | "warn" | "bad"; children: React.ReactNode }) {
  const colors = { good: "bg-emerald-50 text-emerald-700 ring-emerald-200", warn: "bg-[#FEF6EE] text-[#C27803] ring-[#FBD7B3]", bad: "bg-rose-50 text-rose-700 ring-rose-200" }[tone];
  return (
    <PublicFrame>
      <div className="mt-8 rounded-2xl border border-[#E6E6E6] bg-white p-8 text-center shadow-card" role={tone === "good" ? "status" : "alert"}>
        <span className={`mx-auto grid h-14 w-14 place-items-center rounded-full ring-1 ${colors}`}>{icon}</span>
        <h1 className="mt-4 text-xl font-extrabold">{title}</h1>
        <div className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#666D7A]">{children}</div>
      </div>
    </PublicFrame>
  );
}
