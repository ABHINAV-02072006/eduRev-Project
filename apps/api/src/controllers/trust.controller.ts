import type { NextFunction, Request, Response } from "express";
import { consume } from "../utils/rate-limit.js";
import {
  createFeedbackLinkService,
  getCertificateForOpportunityService,
  getFeedbackService,
  getPublicFeedbackRequestService,
  issueCertificateService,
  listStudentCertificatesService,
  revokeCertificateService,
  revokeFeedbackLinkService,
  setFeedbackConsentService,
  submitPublicFeedbackService,
  verifyCertificateService,
} from "../services/trust.service.js";

// Phase 6 trust features (docs/modules/trust.md): certificates (T2) and client feedback links (T1).

const param = (value: string | string[] | undefined): string => (Array.isArray(value) ? value[0] : value || "");

/** Errors keep their status; public pages also get a `code` for the matching screen. Never DB internals (S11). */
function fail(res: Response, err: any, fallback: string) {
  const status = err?.statusCode || 500;
  res.status(status).json({ message: status >= 500 ? fallback : err.message || fallback, ...(err?.code && typeof err.code === "string" ? { code: err.code } : {}) });
}

/**
 * Public pages are rate-limited per device (like sign-up), with generous limits because a whole campus or office can
 * share one address. Env RATE_LIMIT_<BUCKET> overrides.
 */
export function limitPublic(bucket: string, defaultLimit: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const limit = Number(process.env[`RATE_LIMIT_${bucket.toUpperCase()}`] ?? defaultLimit);
    if (!consume(`${bucket}:${req.ip ?? "unknown"}`, limit, windowMs)) {
      res.status(429).json({ message: "Too many requests from this device. Please wait a few minutes and try again." });
      return;
    }
    next();
  };
}

/* ---------------- T2: certificates ---------------- */

export async function listStudentCertificatesHandler(req: Request, res: Response): Promise<void> {
  try {
    res.json({ data: await listStudentCertificatesService(param(req.params.id)) });
  } catch (err) {
    fail(res, err, "Couldn't load the certificates.");
  }
}

export async function getCertificateHandler(req: Request, res: Response): Promise<void> {
  try {
    res.json({ data: await getCertificateForOpportunityService(req.user!, param(req.params.id)) });
  } catch (err) {
    fail(res, err, "Couldn't load the certificate.");
  }
}

export async function issueCertificateHandler(req: Request, res: Response): Promise<void> {
  try {
    const { certificate, created } = await issueCertificateService(req.user!, param(req.params.id));
    res.status(created ? 201 : 200).json({ data: certificate, message: created ? "Certificate issued." : "Certificate already issued." });
  } catch (err) {
    fail(res, err, "Couldn't issue the certificate.");
  }
}

export async function revokeCertificateHandler(req: Request, res: Response): Promise<void> {
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (reason.length < 5 || reason.length > 300) {
    res.status(400).json({ message: "Give a reason for revoking (5 to 300 characters)." });
    return;
  }
  try {
    res.json({ data: await revokeCertificateService(req.user!, param(req.params.code), reason), message: "Certificate revoked." });
  } catch (err) {
    fail(res, err, "Couldn't revoke the certificate.");
  }
}

/** Public: GET /verify/:code. */
export async function verifyCertificateHandler(req: Request, res: Response): Promise<void> {
  try {
    res.set("Cache-Control", "no-store"); // a revoke must show at once
    res.json({ data: await verifyCertificateService(param(req.params.code)) });
  } catch (err) {
    fail(res, err, "Couldn't check the certificate.");
  }
}

/* ---------------- T1: client feedback ---------------- */

export async function getFeedbackHandler(req: Request, res: Response): Promise<void> {
  try {
    res.json({ data: await getFeedbackService(req.user!, param(req.params.id)) });
  } catch (err) {
    fail(res, err, "Couldn't load the client feedback.");
  }
}

export async function createFeedbackLinkHandler(req: Request, res: Response): Promise<void> {
  try {
    const data = await createFeedbackLinkService(req.user!, param(req.params.id));
    res.set("Cache-Control", "no-store"); // the token is shown once
    res.status(201).json({ data, message: "Feedback link ready. Copy it now: it is shown only once." });
  } catch (err) {
    fail(res, err, "Couldn't create the feedback link.");
  }
}

export async function revokeFeedbackLinkHandler(req: Request, res: Response): Promise<void> {
  try {
    res.json({ data: await revokeFeedbackLinkService(req.user!, param(req.params.id)), message: "Feedback link revoked." });
  } catch (err) {
    fail(res, err, "Couldn't revoke the feedback link.");
  }
}

export async function setFeedbackConsentHandler(req: Request, res: Response): Promise<void> {
  const show = req.body?.showOnPortfolio;
  if (typeof show !== "boolean") {
    res.status(400).json({ message: "showOnPortfolio must be true or false." });
    return;
  }
  try {
    res.json({ data: await setFeedbackConsentService(req.user!, param(req.params.id), show), message: show ? "Shown on your portfolio." : "Hidden from your portfolio." });
  } catch (err) {
    fail(res, err, "Couldn't save your choice.");
  }
}

/** Public: GET /feedback/:token. */
export async function getPublicFeedbackHandler(req: Request, res: Response): Promise<void> {
  try {
    res.set("Cache-Control", "no-store");
    res.json({ data: await getPublicFeedbackRequestService(param(req.params.token)) });
  } catch (err) {
    fail(res, err, "Couldn't open this feedback link.");
  }
}

/** Public: POST /feedback/:token. */
export async function submitPublicFeedbackHandler(req: Request, res: Response): Promise<void> {
  try {
    await submitPublicFeedbackService(param(req.params.token), req.body);
    res.status(201).json({ data: { received: true }, message: "Thank you! Your feedback was sent." });
  } catch (err) {
    fail(res, err, "Couldn't send your feedback. Please try again.");
  }
}
