import type { Tier } from "./index";

// Phase 6 trust features (docs/modules/trust.md): delivery certificates with a public verify page (T2) and client
// feedback through a one-time link (T1). Rules live here once, for the API and the web app.

/* ---------------- T2: delivery certificates ---------------- */

/** Unambiguous letters and digits (Crockford base32: no I, L, O, U), so a code read aloud or typed is hard to get wrong. */
export const CERTIFICATE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/** "RV-" + 3 groups of 4 = 12 random characters (60 bits): far too many to guess, even without the rate limit. */
export const CERTIFICATE_CODE_PATTERN = /^RV-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;

/**
 * Tidies a typed or scanned code: upper case, no spaces, missing dashes added, and the look-alike letters
 * O → 0 and I / L → 1 (as Crockford base32 reads them). Returns null when it can't be a certificate code.
 */
export function normalizeCertificateCode(input: string | null | undefined): string | null {
  if (!input) return null;
  let raw = String(input).toUpperCase().replace(/[\s_-]+/g, "");
  if (raw.length === 14 && raw.startsWith("RV")) raw = raw.slice(2); // "RV" + 12; a bare 12-character code may itself start with RV
  raw = raw.replace(/O/g, "0").replace(/[IL]/g, "1");
  if (raw.length !== 12) return null;
  const code = `RV-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
  return CERTIFICATE_CODE_PATTERN.test(code) ? code : null;
}

/**
 * One certificate per confirmed delivery. The facts are copied when it's issued, so the certificate and its verify
 * page keep saying exactly what was true then. Never holds money, CGPA, email or phone.
 */
export interface Certificate {
  code: string;
  opportunityId: string;
  studentId: string;
  studentName: string;
  projectTitle: string;
  client?: string;
  category?: string;
  skills: string[];
  deliveredAt: string;
  onTime: boolean;
  /** The student's official tier when the certificate was issued. */
  tierAtIssue: Tier;
  issuedAt: string;
  issuedBy: string;
  revokedAt?: string;
  revokedBy?: string;
  revokeReason?: string;
}

/** What anyone with the code sees on /verify (public). The revoke reason and who acted stay private. */
export interface CertificateVerification {
  code: string;
  status: "VALID" | "REVOKED";
  issuer: string;
  studentName: string;
  projectTitle: string;
  client?: string;
  category?: string;
  skills: string[];
  deliveredAt: string;
  onTime: boolean;
  tierAtIssue: Tier;
  issuedAt: string;
  revokedAt?: string;
}

/** A completed delivery of one student and its certificate, if one has been issued. */
export interface StudentCertificateItem {
  opportunityId: string;
  projectTitle: string;
  client?: string;
  deliveredAt?: string;
  onTime: boolean;
  certificate?: Certificate;
}

/* ---------------- T1: client feedback ---------------- */

/** How long a feedback link works. */
export const FEEDBACK_LINK_DAYS = 30;
export const FEEDBACK_COMMENT_MAX = 1000;
export const FEEDBACK_NAME_MAX = 80;

/** What the client fills in (1–5 stars for each rating). */
export interface ClientFeedback {
  quality: number;
  communication: number;
  comment?: string;
  reviewerName: string;
  reviewerRole?: string;
  submittedAt: string;
}

/** NONE: no link yet. PENDING: a link is out. EXPIRED / REVOKED: it can't be used any more. SUBMITTED: the client answered. */
export type FeedbackLinkStatus = "NONE" | "PENDING" | "EXPIRED" | "REVOKED" | "SUBMITTED";

/** The feedback for one delivered project, as staff and the delivering student see it. */
export interface FeedbackSummary {
  opportunityId: string;
  studentId?: string;
  status: FeedbackLinkStatus;
  createdAt?: string;
  createdBy?: string;
  expiresAt?: string;
  feedback?: ClientFeedback;
  /** The student agreed to show it on their portfolio (off until they choose). */
  showOnPortfolio: boolean;
}

/** What the client sees when they open the link (public). */
export interface PublicFeedbackRequest {
  projectTitle: string;
  client?: string;
  studentName: string;
  deliveredAt?: string;
  expiresAt: string;
  issuer: string;
}

/** Checks what a client sent. Returns the cleaned feedback, or the first problem as a message. */
export function validateClientFeedback(body: unknown): { ok: true; value: Omit<ClientFeedback, "submittedAt"> } | { ok: false; message: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const stars = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5;
  if (!stars(b.quality)) return { ok: false, message: "Rate the quality of the work from 1 to 5 stars." };
  if (!stars(b.communication)) return { ok: false, message: "Rate the communication from 1 to 5 stars." };
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const reviewerName = text(b.reviewerName);
  if (reviewerName.length < 2) return { ok: false, message: "Please add your name." };
  if (reviewerName.length > FEEDBACK_NAME_MAX) return { ok: false, message: `Your name can be at most ${FEEDBACK_NAME_MAX} characters.` };
  const reviewerRole = text(b.reviewerRole);
  if (reviewerRole.length > FEEDBACK_NAME_MAX) return { ok: false, message: `Your role can be at most ${FEEDBACK_NAME_MAX} characters.` };
  const comment = text(b.comment);
  if (comment.length > FEEDBACK_COMMENT_MAX) return { ok: false, message: `The comment can be at most ${FEEDBACK_COMMENT_MAX} characters.` };
  return {
    ok: true,
    value: {
      quality: b.quality as number,
      communication: b.communication as number,
      reviewerName,
      ...(reviewerRole ? { reviewerRole } : {}),
      ...(comment ? { comment } : {}),
    },
  };
}
