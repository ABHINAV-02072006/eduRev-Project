import { Router } from "express";
import {
  createFeedbackLinkHandler,
  getCertificateHandler,
  getFeedbackHandler,
  getPublicFeedbackHandler,
  issueCertificateHandler,
  limitPublic,
  listStudentCertificatesHandler,
  revokeCertificateHandler,
  revokeFeedbackLinkHandler,
  setFeedbackConsentHandler,
  submitPublicFeedbackHandler,
  verifyCertificateHandler,
} from "../controllers/trust.controller.js";
import { recordActivity } from "../middleware/activity.middleware.js";
import { authenticate, requirePermission, requireSelfOrPermission } from "../middleware/auth.middleware.js";
import { limitPerUser } from "../middleware/security.middleware.js";

// Phase 6 trust features (docs/modules/trust.md). Mounted at /api. Full paths, so the module stays in one file.

const QUARTER_HOUR = 15 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const trustLimit = limitPerUser("trust", 60, HOUR);

const router = Router();

/* ---- Public (no sign-in): the only routes besides login, health, sign-up and password reset ---- */
// T2: anyone holding a certificate code (QR scan or typed) checks it
router.get("/verify/:code", limitPublic("verify", 120, QUARTER_HOUR), verifyCertificateHandler);
// T1: the client opens the one-time link and sends feedback once
router.get("/feedback/:token", limitPublic("feedback_view", 60, QUARTER_HOUR), getPublicFeedbackHandler);
router.post("/feedback/:token", limitPublic("feedback_send", 10, HOUR), submitPublicFeedbackHandler);

/* ---- T2: certificates ---- */
router.get("/students/:id/certificates", authenticate, requireSelfOrPermission("STUDENT_RECORDS_VIEW"), listStudentCertificatesHandler);
// The delivering student or staff (checked in the service)
router.get("/opportunities/:id/certificate", authenticate, getCertificateHandler);
router.post("/opportunities/:id/certificate", authenticate, requirePermission("CERTIFICATE_ISSUE"), trustLimit, issueCertificateHandler);
router.post(
  "/certificates/:code/revoke",
  authenticate,
  requirePermission("CERTIFICATE_REVOKE"),
  recordActivity("CERTIFICATE_REVOKED", (req, body) => ({
    summary: `Revoked certificate ${body?.data?.code} for "${body?.data?.projectTitle}"`,
    reason: req.body?.reason,
    studentId: body?.data?.studentId,
    targetType: "certificate",
    targetId: body?.data?.code,
  })),
  revokeCertificateHandler
);

/* ---- T1: client feedback ---- */
// The delivering student or staff (checked in the service)
router.get("/opportunities/:id/feedback", authenticate, getFeedbackHandler);
// Never log the token: only which project and student
router.post(
  "/opportunities/:id/feedback-link",
  authenticate,
  requirePermission("CLIENT_FEEDBACK_REQUEST"),
  trustLimit,
  recordActivity("FEEDBACK_LINK_CREATED", (req, body) => ({
    summary: `Created a client feedback link for ${req.params.id}`,
    studentId: body?.data?.summary?.studentId,
    targetType: "opportunity",
    targetId: String(req.params.id),
  })),
  createFeedbackLinkHandler
);
router.delete(
  "/opportunities/:id/feedback-link",
  authenticate,
  requirePermission("CLIENT_FEEDBACK_REQUEST"),
  trustLimit,
  recordActivity("FEEDBACK_LINK_REVOKED", (req, body) => ({
    summary: `Revoked the client feedback link for ${req.params.id}`,
    studentId: body?.data?.studentId,
    targetType: "opportunity",
    targetId: String(req.params.id),
  })),
  revokeFeedbackLinkHandler
);
// The delivering student only (identity from the token, checked in the service)
router.patch("/opportunities/:id/feedback/consent", authenticate, requirePermission("PROJECT_WORK"), trustLimit, setFeedbackConsentHandler);

export default router;
