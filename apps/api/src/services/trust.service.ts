import { createHash, randomBytes, randomInt } from "node:crypto";
import {
  CERTIFICATE_ALPHABET,
  FEEDBACK_LINK_DAYS,
  can,
  normalizeCertificateCode,
  validateClientFeedback,
  type Allocation,
  type Certificate,
  type CertificateVerification,
  type FeedbackSummary,
  type PublicFeedbackRequest,
  type StudentCertificateItem,
  type User,
} from "@edurev/types";
import { isDbConnected } from "../config/db.js";
import { CertificateModel, ClientFeedbackModel, type ClientFeedbackDocument } from "../models/index.js";
import { getSettingsService } from "./analytics.service.js";
import { allocationsOfStudent, findAllocation, findStudent, httpError, notifyStudent, opportunitiesByIds, strip } from "./workload.js";

// Phase 6 trust features (docs/modules/trust.md). T2: a certificate for each confirmed delivery, checked by anyone on
// the public /verify page. T1: a one-time link the client uses to rate delivered work. Both storage modes.

type Actor = Omit<User, "passwordHash">;

/** Demo data mode storage (the API's in-memory fallback; the web app never shows these as real records). */
const memory = { certificates: [] as Certificate[], feedback: [] as ClientFeedbackDocument[] };

const isDuplicateKey = (err: unknown) => (err as { code?: number })?.code === 11000;

/** An error with a machine-readable `code` next to the message (public pages show a matching screen). */
function codedError(message: string, statusCode: number, code: string) {
  const err = httpError(message, statusCode);
  err.code = code;
  return err;
}

async function issuerName(): Promise<string> {
  try {
    return (await getSettingsService()).organizationName?.trim() || "REVALANCHE";
  } catch {
    return "REVALANCHE";
  }
}

/** The student who delivered the work, or staff who may see student records. Anyone else: 403. */
function assertCanSee(actor: Actor, allocation: Allocation) {
  if (actor.role === "STUDENT") {
    if (actor.studentId !== allocation.studentId) throw httpError("Only the student who delivered this work can see this.", 403);
    return;
  }
  if (!can(actor.role, "STUDENT_RECORDS_VIEW")) throw httpError(`Forbidden: Role '${actor.role}' is not authorized to perform this action.`, 403);
}

async function completedAllocation(opportunityId: string): Promise<Allocation> {
  const allocation = await findAllocation(opportunityId);
  if (!allocation) throw httpError("No allocated work was found for this opportunity.", 404);
  return allocation;
}

/* ================================ T2: certificates ================================ */

export function newCertificateCode(): string {
  let body = "";
  for (let i = 0; i < 12; i++) body += CERTIFICATE_ALPHABET[randomInt(CERTIFICATE_ALPHABET.length)];
  return `RV-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
}

async function certificateByOpportunity(opportunityId: string): Promise<Certificate | null> {
  if (isDbConnected()) {
    const doc = await CertificateModel.findOne({ opportunityId }).lean();
    return doc ? strip<Certificate>(doc) : null;
  }
  return memory.certificates.find((c) => c.opportunityId === opportunityId) ?? null;
}

async function certificateByCode(code: string): Promise<Certificate | null> {
  if (isDbConnected()) {
    const doc = await CertificateModel.findOne({ code }).lean();
    return doc ? strip<Certificate>(doc) : null;
  }
  return memory.certificates.find((c) => c.code === code) ?? null;
}

/** A student's completed deliveries, each with its certificate if one was issued. Newest first. */
export async function listStudentCertificatesService(studentId: string): Promise<StudentCertificateItem[]> {
  const done = (await allocationsOfStudent(studentId)).filter((a) => a.status === "COMPLETED");
  const ids = done.map((a) => a.opportunityId);
  const opps = await opportunitiesByIds(ids);
  const certs: Certificate[] = isDbConnected()
    ? ids.length
      ? (await CertificateModel.find({ opportunityId: { $in: ids } }).lean()).map((c) => strip<Certificate>(c))
      : []
    : memory.certificates.filter((c) => ids.includes(c.opportunityId));
  return done
    .map((a) => {
      const opp = opps.get(a.opportunityId);
      const certificate = certs.find((c) => c.opportunityId === a.opportunityId && c.studentId === studentId);
      return {
        opportunityId: a.opportunityId,
        projectTitle: opp?.project || opp?.title || "Client project",
        ...(opp?.client ? { client: opp.client } : {}),
        ...(a.deliveredAt ? { deliveredAt: a.deliveredAt } : {}),
        onTime: Boolean(a.onTime),
        ...(certificate ? { certificate } : {}),
      };
    })
    .sort((x, y) => String(y.deliveredAt ?? "").localeCompare(String(x.deliveredAt ?? "")));
}

/** The certificate of one delivered project (the delivering student or staff), or null if none was issued yet. */
export async function getCertificateForOpportunityService(actor: Actor, opportunityId: string): Promise<Certificate | null> {
  const allocation = await completedAllocation(opportunityId);
  assertCanSee(actor, allocation);
  const cert = await certificateByOpportunity(opportunityId);
  return cert && cert.studentId === allocation.studentId ? cert : null;
}

/**
 * Issues the certificate for a confirmed delivery, once. Asking again returns the same certificate (also when it was
 * revoked: revoked stays revoked). Two requests at the same moment get the same one (unique index on the project).
 */
export async function issueCertificateService(actor: Actor, opportunityId: string): Promise<{ certificate: Certificate; created: boolean }> {
  const allocation = await completedAllocation(opportunityId);
  if (actor.role === "STUDENT" && actor.studentId !== allocation.studentId) throw httpError("You can only get certificates for work you delivered.", 403);
  if (allocation.status !== "COMPLETED") throw httpError("A certificate is issued once staff confirm the delivery.", 409);

  const existing = await certificateByOpportunity(opportunityId);
  if (existing) return { certificate: existing, created: false };

  const [opps, student] = await Promise.all([opportunitiesByIds([opportunityId]), findStudent(allocation.studentId)]);
  const opp = opps.get(opportunityId);
  if (!student) throw httpError("The student who delivered this work no longer has a record.", 404);
  const base: Omit<Certificate, "code"> = {
    opportunityId,
    studentId: allocation.studentId,
    studentName: student.name,
    projectTitle: opp?.project || opp?.title || "Client project",
    ...(opp?.client ? { client: opp.client } : {}),
    ...(opp?.category ? { category: opp.category } : {}),
    skills: opp?.skills ?? [],
    deliveredAt: allocation.deliveredAt ?? new Date().toISOString(),
    onTime: Boolean(allocation.onTime),
    tierAtIssue: student.tier,
    issuedAt: new Date().toISOString(),
    issuedBy: actor.name,
  };

  if (!isDbConnected()) {
    const certificate = { code: newCertificateCode(), ...base };
    memory.certificates.push(certificate);
    return { certificate, created: true };
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const doc = await CertificateModel.create({ code: newCertificateCode(), ...base });
      return { certificate: strip<Certificate>(doc.toObject()), created: true };
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;
      // Same project issued at the same moment by another request: return that one. Otherwise the code collided: retry.
      const raced = await certificateByOpportunity(opportunityId);
      if (raced) return { certificate: raced, created: false };
    }
  }
  throw httpError("Couldn't create a certificate code. Please try again.", 500);
}

/** Revokes a certificate with a reason (conditional: a certificate is revoked once). The student is told. */
export async function revokeCertificateService(actor: Actor, rawCode: string, reason: string): Promise<Certificate> {
  const code = normalizeCertificateCode(rawCode);
  if (!code) throw httpError("Certificate not found.", 404);
  const at = new Date().toISOString();
  const change = { revokedAt: at, revokedBy: actor.name, revokeReason: reason };
  let saved: Certificate | null;
  if (isDbConnected()) {
    const doc = await CertificateModel.findOneAndUpdate({ code, revokedAt: { $exists: false } }, { $set: change }, { new: true }).lean();
    saved = doc ? strip<Certificate>(doc) : null;
  } else {
    const cert = memory.certificates.find((c) => c.code === code && !c.revokedAt);
    saved = cert ? Object.assign(cert, change) : null;
  }
  if (!saved) {
    if (await certificateByCode(code)) throw httpError("This certificate is already revoked.", 409);
    throw httpError("Certificate not found.", 404);
  }
  await notifyStudent(
    saved.studentId,
    `Certificate revoked: ${saved.projectTitle}`,
    `Your certificate ${saved.code} for "${saved.projectTitle}" was revoked by staff. Reason: ${reason}\n\nAnyone who checks it now sees "Revoked". Please contact your cell coordinator if you think this is a mistake.`,
    true
  );
  return saved;
}

/** Public: what a certificate says, for anyone holding the code. Never the revoke reason, who acted, or the student's id. */
export async function verifyCertificateService(rawCode: string): Promise<CertificateVerification> {
  const code = normalizeCertificateCode(rawCode);
  const cert = code ? await certificateByCode(code) : null;
  if (!cert) throw httpError("No certificate has this code. Check the code and try again.", 404);
  return {
    code: cert.code,
    status: cert.revokedAt ? "REVOKED" : "VALID",
    issuer: await issuerName(),
    studentName: cert.studentName,
    projectTitle: cert.projectTitle,
    ...(cert.client ? { client: cert.client } : {}),
    ...(cert.category ? { category: cert.category } : {}),
    skills: cert.skills ?? [],
    deliveredAt: cert.deliveredAt,
    onTime: cert.onTime,
    tierAtIssue: cert.tierAtIssue,
    issuedAt: cert.issuedAt,
    ...(cert.revokedAt ? { revokedAt: cert.revokedAt } : {}),
  };
}

/* ================================ T1: client feedback ================================ */

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
/** 32 random bytes as base64url = 43 characters. Anything else can't be a link token. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function feedbackStatus(doc: ClientFeedbackDocument | null | undefined, now = new Date()): FeedbackSummary["status"] {
  if (!doc) return "NONE";
  if (doc.feedback?.submittedAt) return "SUBMITTED";
  if (doc.revokedAt) return "REVOKED";
  if (!doc.tokenHash || !doc.expiresAt) return "NONE";
  return new Date(doc.expiresAt).getTime() <= now.getTime() ? "EXPIRED" : "PENDING";
}

function summarize(opportunityId: string, doc: ClientFeedbackDocument | null): FeedbackSummary {
  const status = feedbackStatus(doc);
  if (!doc) return { opportunityId, status, showOnPortfolio: false };
  return {
    opportunityId,
    studentId: doc.studentId,
    status,
    ...(doc.createdAt ? { createdAt: doc.createdAt } : {}),
    ...(doc.createdBy ? { createdBy: doc.createdBy } : {}),
    ...(doc.expiresAt ? { expiresAt: doc.expiresAt } : {}),
    ...(doc.feedback?.submittedAt ? { feedback: doc.feedback } : {}),
    showOnPortfolio: Boolean(doc.showOnPortfolio),
  };
}

async function feedbackByOpportunity(opportunityId: string): Promise<ClientFeedbackDocument | null> {
  if (isDbConnected()) {
    const doc = await ClientFeedbackModel.findOne({ opportunityId }).lean();
    return doc ? strip<ClientFeedbackDocument>(doc) : null;
  }
  return memory.feedback.find((f) => f.opportunityId === opportunityId) ?? null;
}

async function feedbackByToken(token: string): Promise<ClientFeedbackDocument | null> {
  if (!TOKEN_PATTERN.test(token)) return null;
  const tokenHash = hashToken(token);
  if (isDbConnected()) {
    const doc = await ClientFeedbackModel.findOne({ tokenHash }).lean();
    return doc ? strip<ClientFeedbackDocument>(doc) : null;
  }
  return memory.feedback.find((f) => f.tokenHash === tokenHash) ?? null;
}

/** Staff and the delivering student: the link status and the client's answer. */
export async function getFeedbackService(actor: Actor, opportunityId: string): Promise<FeedbackSummary> {
  const allocation = await completedAllocation(opportunityId);
  assertCanSee(actor, allocation);
  const doc = await feedbackByOpportunity(opportunityId);
  return summarize(opportunityId, doc && doc.studentId === allocation.studentId ? doc : null);
}

/**
 * Creates the one-time link (or a new one, which stops the old link). Only the token's hash is stored, so the link is
 * shown once, to the staff member who made it. Refused once the client has answered.
 */
export async function createFeedbackLinkService(actor: Actor, opportunityId: string): Promise<{ token: string; path: string; expiresAt: string; summary: FeedbackSummary }> {
  const allocation = await completedAllocation(opportunityId);
  if (allocation.status !== "COMPLETED") throw httpError("Ask for client feedback once the delivery is confirmed.", 409);

  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const fields = {
    studentId: allocation.studentId,
    tokenHash: hashToken(token),
    createdAt: now.toISOString(),
    createdBy: actor.name,
    expiresAt: new Date(now.getTime() + FEEDBACK_LINK_DAYS * 86400000).toISOString(),
  };
  const answered = () => httpError("The client already sent feedback for this project.", 409);

  let doc: ClientFeedbackDocument | null;
  if (isDbConnected()) {
    try {
      // Conditional: never replaces a link whose feedback already arrived (then the upsert hits the unique index)
      const saved = await ClientFeedbackModel.findOneAndUpdate(
        { opportunityId, "feedback.submittedAt": { $exists: false } },
        { $set: fields, $unset: { revokedAt: 1, revokedBy: 1 }, $setOnInsert: { showOnPortfolio: false } },
        { upsert: true, new: true }
      ).lean();
      doc = saved ? strip<ClientFeedbackDocument>(saved) : null;
    } catch (err) {
      if (isDuplicateKey(err)) throw answered();
      throw err;
    }
  } else {
    const current = memory.feedback.find((f) => f.opportunityId === opportunityId);
    if (current?.feedback?.submittedAt) throw answered();
    if (current) {
      delete current.revokedAt;
      delete current.revokedBy;
      doc = Object.assign(current, fields);
    } else {
      doc = { opportunityId, showOnPortfolio: false, ...fields };
      memory.feedback.push(doc);
    }
  }
  return { token, path: `/feedback/${token}`, expiresAt: fields.expiresAt, summary: summarize(opportunityId, doc) };
}

/** Stops the open link (conditional: only an open, unanswered link). */
export async function revokeFeedbackLinkService(actor: Actor, opportunityId: string): Promise<FeedbackSummary> {
  await completedAllocation(opportunityId);
  const change = { revokedAt: new Date().toISOString(), revokedBy: actor.name };
  let doc: ClientFeedbackDocument | null;
  if (isDbConnected()) {
    const saved = await ClientFeedbackModel.findOneAndUpdate(
      { opportunityId, tokenHash: { $exists: true }, revokedAt: { $exists: false }, "feedback.submittedAt": { $exists: false } },
      { $set: change },
      { new: true }
    ).lean();
    doc = saved ? strip<ClientFeedbackDocument>(saved) : null;
  } else {
    const current = memory.feedback.find((f) => f.opportunityId === opportunityId && f.tokenHash && !f.revokedAt && !f.feedback?.submittedAt);
    doc = current ? Object.assign(current, change) : null;
  }
  if (!doc) throw httpError("There's no open feedback link to revoke.", 409);
  return summarize(opportunityId, doc);
}

/** The delivering student chooses whether the client's feedback appears on their portfolio. */
export async function setFeedbackConsentService(actor: Actor, opportunityId: string, show: boolean): Promise<FeedbackSummary> {
  const allocation = await completedAllocation(opportunityId);
  if (actor.studentId !== allocation.studentId) throw httpError("Only the student who delivered this work can choose this.", 403);
  let doc: ClientFeedbackDocument | null;
  if (isDbConnected()) {
    const saved = await ClientFeedbackModel.findOneAndUpdate(
      { opportunityId, studentId: allocation.studentId, "feedback.submittedAt": { $exists: true } },
      { $set: { showOnPortfolio: show } },
      { new: true }
    ).lean();
    doc = saved ? strip<ClientFeedbackDocument>(saved) : null;
  } else {
    const current = memory.feedback.find((f) => f.opportunityId === opportunityId && f.studentId === allocation.studentId && f.feedback?.submittedAt);
    doc = current ? Object.assign(current, { showOnPortfolio: show }) : null;
  }
  if (!doc) throw httpError("There's no client feedback for this project yet.", 409);
  return summarize(opportunityId, doc);
}

/** Why a link can't be used (public). Unknown tokens are 404; known but finished links are 410 with a code. */
function closedLinkError(status: FeedbackSummary["status"]) {
  if (status === "SUBMITTED") return codedError("Thank you: feedback for this project was already received.", 410, "FEEDBACK_ALREADY_SENT");
  if (status === "REVOKED") return codedError("This feedback link was withdrawn. Ask the institution for a new one if you still want to give feedback.", 410, "FEEDBACK_LINK_REVOKED");
  if (status === "EXPIRED") return codedError("This feedback link has expired. Ask the institution for a new one.", 410, "FEEDBACK_LINK_EXPIRED");
  return httpError("This feedback link isn't valid. Check that you copied the whole link.", 404);
}

/** Public: what the client sees when they open the link. */
export async function getPublicFeedbackRequestService(token: string): Promise<PublicFeedbackRequest> {
  const doc = await feedbackByToken(token);
  const status = feedbackStatus(doc);
  if (!doc || status !== "PENDING") throw closedLinkError(status);
  const [opps, student, allocation] = await Promise.all([opportunitiesByIds([doc.opportunityId]), findStudent(doc.studentId), findAllocation(doc.opportunityId)]);
  const opp = opps.get(doc.opportunityId);
  return {
    projectTitle: opp?.project || opp?.title || "Client project",
    ...(opp?.client ? { client: opp.client } : {}),
    studentName: student?.name ?? "the student",
    ...(allocation?.deliveredAt ? { deliveredAt: allocation.deliveredAt } : {}),
    expiresAt: doc.expiresAt!,
    issuer: await issuerName(),
  };
}

/** Public: the client sends feedback. Single use: one conditional update, so a second send (or a double click) fails. */
export async function submitPublicFeedbackService(token: string, body: unknown): Promise<void> {
  const checked = validateClientFeedback(body);
  if (!checked.ok) throw httpError(checked.message, 400);
  const doc = await feedbackByToken(token);
  if (!doc) throw closedLinkError("NONE");
  const now = new Date().toISOString();
  const feedback = { ...checked.value, submittedAt: now };

  let saved: ClientFeedbackDocument | null;
  if (isDbConnected()) {
    const updated = await ClientFeedbackModel.findOneAndUpdate(
      { tokenHash: doc.tokenHash, "feedback.submittedAt": { $exists: false }, revokedAt: { $exists: false }, expiresAt: { $gt: now } },
      { $set: { feedback } },
      { new: true }
    ).lean();
    saved = updated ? strip<ClientFeedbackDocument>(updated) : null;
  } else {
    saved = feedbackStatus(doc) === "PENDING" ? Object.assign(doc, { feedback }) : null;
  }
  if (!saved) throw closedLinkError(feedbackStatus(await feedbackByToken(token)));

  const opp = (await opportunitiesByIds([saved.opportunityId])).get(saved.opportunityId);
  const title = opp?.project || opp?.title || "your project";
  await notifyStudent(
    saved.studentId,
    `Client feedback received: ${title}`,
    `${feedback.reviewerName}${feedback.reviewerRole ? ` (${feedback.reviewerRole})` : ""} rated your work on "${title}": quality ${feedback.quality}/5, communication ${feedback.communication}/5.\n\nOpen the project page to read it and choose whether to show it on your portfolio.`
  );
}

/* ================================ portfolio + tests ================================ */

/** Valid certificates and portfolio-approved feedback for a student's delivered projects (used by the portfolio). */
export async function trustFactsFor(studentId: string, opportunityIds: string[]): Promise<{ certificates: Map<string, string>; feedback: Map<string, ClientFeedbackDocument["feedback"]> }> {
  const certificates = new Map<string, string>();
  const feedback = new Map<string, ClientFeedbackDocument["feedback"]>();
  if (opportunityIds.length === 0) return { certificates, feedback };
  const certs: Certificate[] = isDbConnected()
    ? (await CertificateModel.find({ studentId, opportunityId: { $in: opportunityIds }, revokedAt: { $exists: false } }).lean()).map((c) => strip<Certificate>(c))
    : memory.certificates.filter((c) => c.studentId === studentId && opportunityIds.includes(c.opportunityId) && !c.revokedAt);
  const notes: ClientFeedbackDocument[] = isDbConnected()
    ? (await ClientFeedbackModel.find({ studentId, opportunityId: { $in: opportunityIds }, showOnPortfolio: true, "feedback.submittedAt": { $exists: true } }).lean()).map((f) => strip<ClientFeedbackDocument>(f))
    : memory.feedback.filter((f) => f.studentId === studentId && opportunityIds.includes(f.opportunityId) && f.showOnPortfolio && f.feedback?.submittedAt);
  for (const c of certs) certificates.set(c.opportunityId, c.code);
  for (const f of notes) feedback.set(f.opportunityId, f.feedback);
  return { certificates, feedback };
}

/** Test helper: removes certificates and feedback for these projects (both storage modes). */
export async function deleteTrustRecordsFor(opportunityIds: string[]): Promise<void> {
  if (isDbConnected()) {
    await CertificateModel.deleteMany({ opportunityId: { $in: opportunityIds } });
    await ClientFeedbackModel.deleteMany({ opportunityId: { $in: opportunityIds } });
  }
  memory.certificates = memory.certificates.filter((c) => !opportunityIds.includes(c.opportunityId));
  memory.feedback = memory.feedback.filter((f) => !opportunityIds.includes(f.opportunityId));
}

/** Test helper: moves a feedback link's expiry (to test expired links in both storage modes). */
export async function setFeedbackExpiryForTests(opportunityId: string, expiresAt: string): Promise<void> {
  if (isDbConnected()) {
    await ClientFeedbackModel.updateOne({ opportunityId }, { $set: { expiresAt } });
    return;
  }
  const doc = memory.feedback.find((f) => f.opportunityId === opportunityId);
  if (doc) doc.expiresAt = expiresAt;
}
