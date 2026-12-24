import { after, before, describe, it } from "node:test";
import assert from "node:assert";
import type { Server } from "node:http";
import { CERTIFICATE_CODE_PATTERN, normalizeCertificateCode, validateClientFeedback, type Allocation, type Opportunity, type Student } from "@edurev/types";
import { allocations as mockAllocations, opportunities as mockOpportunities, students as mockStudents } from "@edurev/mock-data";
import { isDbConnected } from "../config/db.js";
import { AllocationModel, OpportunityModel, StudentModel } from "../models/index.js";
import { deleteTrustRecordsFor, newCertificateCode, setFeedbackExpiryForTests } from "../services/trust.service.js";
import { createToken, makeClient, startTestServer, stopTestServer, type TestUser, type TestUserKey } from "./helpers.js";

// Phase 6 trust features (docs/modules/trust.md): T2 certificates + public verify page, T1 client feedback links.

const SID = "stu-test-trust";
const OTHER_SID = "stu-test-trust-other";
const OPP_DONE = "opp-test-trust-done"; // delivered by SID: certificate + feedback
const OPP_FRESH = "opp-test-trust-fresh"; // delivered by SID: consent before any feedback, expired links
const OPP_LIVE = "opp-test-trust-live"; // allocated to SID, not delivered yet
const OPP_OTHER = "opp-test-trust-other"; // delivered by another student
const OPP_IDS = [OPP_DONE, OPP_FRESH, OPP_LIVE, OPP_OTHER];

const student = (id: string, name: string): Student => ({
  id, name, email: `${id}@example.com`, avatarInitials: "TT", program: "Computer Science", course: "B.Tech", year: 3, tier: "TIER_2", status: "ACTIVE",
  skills: ["React"], trainingProgress: 50, progress: 50, cgpa: 8.5, joinedAt: "2026-01-10", projectsCompleted: 1, earnings: 0, mentor: "Elena Martin",
});
const opportunity = (id: string): Opportunity => ({
  id, title: `${id} title`, project: `${id} project`, description: "Trust test", client: "Trust Co", company: "Trust Co", category: "Web development",
  skills: ["React", "Node.js"], budget: 5000, currency: "INR", deadline: "2099-12-31", status: "CLOSED", requiredTier: "TIER_1", estimatedHours: 10,
  numberOfBids: 1, slaDeadline: "2099-01-01T00:00:00.000Z", matchScore: 90, deliverables: ["Build"], updatedAt: "2026-10-01",
});
const delivered = (opportunityId: string, studentId: string): Allocation => ({
  opportunityId, studentId, allocatedBy: "Test", allocatedAt: "2026-11-01T00:00:00.000Z", status: "COMPLETED", slaStatus: "COMPLETED",
  deliveredAt: "2026-11-20T10:00:00.000Z", deliveryConfirmedBy: "Test", onTime: true,
});

const SELF: TestUser = { id: "usr-test-trust", name: "Trust Tester", email: "trust.tester@revalanche.local", role: "STUDENT", studentId: SID };
const NOT_ISSUERS: TestUserKey[] = ["editor", "guild", "faculty", "placement", "dean"];

describe("Trust features: certificates and client feedback", () => {
  let server: Server;
  let baseUrl = "";
  const call = makeClient(() => baseUrl);
  const selfToken = createToken(SELF);
  const asSelf = (method: string, path: string, body?: unknown) => call(method, path, { headers: { Authorization: `Bearer ${selfToken}` }, body });
  /** The activity log is written just after the response (E1), so look for the entry for up to 2 s. */
  const activityEntries = async (action: string, match: (e: any) => boolean) => {
    for (let i = 0; i < 20; i++) {
      const log = await call("GET", `/activity?action=${action}`, { as: "admin" });
      if (log.json.data.entries.some(match)) return log.json;
      await new Promise((r) => setTimeout(r, 100));
    }
    return null;
  };

  const cleanup = async () => {
    await deleteTrustRecordsFor(OPP_IDS);
    if (isDbConnected()) {
      await StudentModel.deleteMany({ id: { $in: [SID, OTHER_SID] } });
      await AllocationModel.deleteMany({ opportunityId: { $in: OPP_IDS } });
      await OpportunityModel.deleteMany({ id: { $in: OPP_IDS } });
      return;
    }
    const drop = <T,>(list: T[], match: (item: T) => boolean) => {
      for (let i = list.length - 1; i >= 0; i--) if (match(list[i])) list.splice(i, 1);
    };
    drop(mockStudents, (s) => s.id === SID || s.id === OTHER_SID);
    drop(mockAllocations, (a) => OPP_IDS.includes(a.opportunityId));
    drop(mockOpportunities, (o) => OPP_IDS.includes(o.id));
  };

  before(async () => {
    ({ server, baseUrl } = await startTestServer());
    await cleanup();
    const students = [student(SID, "Trust Tester"), student(OTHER_SID, "Other Tester")];
    const opps = OPP_IDS.map(opportunity);
    const allocs = [
      delivered(OPP_DONE, SID),
      delivered(OPP_FRESH, SID),
      { ...delivered(OPP_LIVE, SID), status: "ALLOCATED" as const, slaStatus: "ACTIVE" as const, deliveredAt: undefined, onTime: undefined },
      delivered(OPP_OTHER, OTHER_SID),
    ];
    if (isDbConnected()) {
      await StudentModel.insertMany(students);
      await OpportunityModel.insertMany(opps);
      await AllocationModel.insertMany(allocs);
    } else {
      mockStudents.push(...students);
      mockOpportunities.push(...opps);
      mockAllocations.push(...allocs);
    }
  });

  after(async () => {
    await cleanup();
    await stopTestServer(server);
  });

  describe("shared rules (pure)", () => {
    it("new certificate codes match the pattern and survive being typed sloppily", () => {
      for (let i = 0; i < 50; i++) {
        const code = newCertificateCode();
        assert.match(code, CERTIFICATE_CODE_PATTERN);
        assert.strictEqual(normalizeCertificateCode(code.toLowerCase().replace(/-/g, " ")), code);
        assert.strictEqual(normalizeCertificateCode(code.slice(3).replace(/-/g, "")), code, "without the RV- prefix");
      }
    });

    it("reads look-alike letters the Crockford way and refuses anything else", () => {
      assert.strictEqual(normalizeCertificateCode("rv-o0il-abcd-1234"), "RV-0011-ABCD-1234");
      assert.strictEqual(normalizeCertificateCode("RVRV12ABCD34"), "RV-RVRV-12AB-CD34", "12 characters that start with RV are a bare code");
      assert.strictEqual(normalizeCertificateCode("RV-RV12-ABCD-3456"), "RV-RV12-ABCD-3456");
      assert.strictEqual(normalizeCertificateCode("RVRV12ABCD3456"), "RV-RV12-ABCD-3456", "prefix + 12 characters");
      assert.strictEqual(normalizeCertificateCode("RV-AAAA-BBBB-CCCU"), null, "U is not in the alphabet");
      assert.strictEqual(normalizeCertificateCode("RV-AAAA-BBBB"), null);
      assert.strictEqual(normalizeCertificateCode(""), null);
      assert.strictEqual(normalizeCertificateCode("<script>"), null);
    });

    it("checks client feedback", () => {
      const good = { quality: 5, communication: 4, reviewerName: "  Asha Rao ", comment: " Great " };
      const ok = validateClientFeedback(good);
      assert.ok(ok.ok);
      if (ok.ok) assert.deepStrictEqual(ok.value, { quality: 5, communication: 4, reviewerName: "Asha Rao", comment: "Great" });
      assert.ok(!validateClientFeedback({ ...good, quality: 0 }).ok);
      assert.ok(!validateClientFeedback({ ...good, communication: 4.5 }).ok);
      assert.ok(!validateClientFeedback({ ...good, reviewerName: "A" }).ok);
      assert.ok(!validateClientFeedback({ ...good, comment: "x".repeat(1001) }).ok);
      assert.ok(!validateClientFeedback(null).ok);
    });
  });

  describe("T2: certificates", () => {
    let code = "";

    it("GET /students/:id/certificates: 401 / 403 for another student / the owner and staff see completed work only", async () => {
      assert.strictEqual((await call("GET", `/students/${SID}/certificates`)).status, 401);
      assert.strictEqual((await call("GET", `/students/${SID}/certificates`, { as: "studentB" })).status, 403);
      const mine = await asSelf("GET", `/students/${SID}/certificates`);
      assert.strictEqual(mine.status, 200);
      const ids = mine.json.data.map((d: { opportunityId: string }) => d.opportunityId).sort();
      assert.deepStrictEqual(ids, [OPP_DONE, OPP_FRESH].sort(), "not the work still in progress");
      assert.ok(mine.json.data.every((d: { certificate?: unknown }) => !d.certificate));
      assert.strictEqual((await call("GET", `/students/${SID}/certificates`, { as: "placement" })).status, 200);
    });

    it("POST /opportunities/:id/certificate: 401, 403 for roles that can't issue and for another student's work", async () => {
      assert.strictEqual((await call("POST", `/opportunities/${OPP_DONE}/certificate`)).status, 401);
      for (const as of NOT_ISSUERS) assert.strictEqual((await call("POST", `/opportunities/${OPP_DONE}/certificate`, { as })).status, 403, as);
      assert.strictEqual((await call("POST", `/opportunities/${OPP_DONE}/certificate`, { as: "studentA" })).status, 403, "not their delivery");
    });

    it("needs a confirmed delivery (409) on a real allocation (404)", async () => {
      assert.strictEqual((await asSelf("POST", `/opportunities/${OPP_LIVE}/certificate`)).status, 409);
      assert.strictEqual((await call("POST", `/opportunities/opp-test-trust-missing/certificate`, { as: "analyst" })).status, 404);
    });

    it("the delivering student gets it once; asking again (or staff asking) returns the same code", async () => {
      const first = await asSelf("POST", `/opportunities/${OPP_DONE}/certificate`);
      assert.strictEqual(first.status, 201);
      code = first.json.data.code;
      assert.match(code, CERTIFICATE_CODE_PATTERN);
      assert.strictEqual(first.json.data.studentName, "Trust Tester");
      assert.strictEqual(first.json.data.projectTitle, `${OPP_DONE} project`);
      assert.strictEqual(first.json.data.tierAtIssue, "TIER_2");
      assert.strictEqual(first.json.data.onTime, true);
      const again = await asSelf("POST", `/opportunities/${OPP_DONE}/certificate`);
      assert.strictEqual(again.status, 200);
      assert.strictEqual(again.json.data.code, code);
      const staff = await call("POST", `/opportunities/${OPP_DONE}/certificate`, { as: "analyst" });
      assert.strictEqual(staff.json.data.code, code);
      assert.ok(!JSON.stringify(first.json).match(/budget|5000|cgpa|email/i), "no money, CGPA or email");
    });

    it("GET /opportunities/:id/certificate: the owner and staff, not another student", async () => {
      assert.strictEqual((await call("GET", `/opportunities/${OPP_DONE}/certificate`)).status, 401);
      assert.strictEqual((await asSelf("GET", `/opportunities/${OPP_DONE}/certificate`)).json.data.code, code);
      assert.strictEqual((await call("GET", `/opportunities/${OPP_DONE}/certificate`, { as: "studentA" })).status, 403);
      assert.strictEqual((await call("GET", `/opportunities/${OPP_DONE}/certificate`, { as: "coordinator" })).json.data.code, code);
      assert.strictEqual((await call("GET", `/opportunities/${OPP_FRESH}/certificate`, { as: "coordinator" })).json.data, null, "not issued yet");
    });

    it("GET /verify/:code is public, accepts a sloppily typed code, and shows only public facts", async () => {
      const res = await call("GET", `/verify/${code}`);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.json.data.status, "VALID");
      assert.strictEqual(res.json.data.studentName, "Trust Tester");
      for (const key of ["studentId", "opportunityId", "issuedBy", "revokeReason", "revokedBy"]) assert.ok(!(key in res.json.data), key);
      assert.strictEqual(res.headers.get("cache-control"), "no-store");
      const typed = await call("GET", `/verify/${encodeURIComponent(code.toLowerCase().replace(/-/g, " "))}`);
      assert.strictEqual(typed.json.data.code, code);
      assert.strictEqual((await call("GET", "/verify/RV-0000-0000-0000")).status, 404);
      assert.strictEqual((await call("GET", "/verify/not-a-code")).status, 404);
    });

    it("the portfolio shows the valid certificate code", async () => {
      const res = await asSelf("GET", `/students/${SID}/portfolio`);
      const done = res.json.data.deliveries.find((d: { title: string }) => d.title === `${OPP_DONE} title`);
      assert.strictEqual(done.certificateCode, code);
    });

    it("POST /certificates/:code/revoke: 401, 403 for roles without CERTIFICATE_REVOKE, 400 without a reason", async () => {
      assert.strictEqual((await call("POST", `/certificates/${code}/revoke`, { body: { reason: "Work was plagiarised" } })).status, 401);
      for (const as of ["studentA", "analyst", "faculty", "dean"] as TestUserKey[]) {
        assert.strictEqual((await call("POST", `/certificates/${code}/revoke`, { as, body: { reason: "Work was plagiarised" } })).status, 403, as);
      }
      assert.strictEqual((await call("POST", `/certificates/${code}/revoke`, { as: "coordinator", body: { reason: "no" } })).status, 400);
    });

    it("revokes once; the verify page then says Revoked (never why); the portfolio drops it; it's logged", async () => {
      const res = await call("POST", `/certificates/${code}/revoke`, { as: "coordinator", body: { reason: "Work was plagiarised" } });
      assert.strictEqual(res.status, 200);
      assert.ok(res.json.data.revokedAt);
      assert.strictEqual((await call("POST", `/certificates/${code}/revoke`, { as: "admin", body: { reason: "Again, by mistake" } })).status, 409);
      assert.strictEqual((await call("POST", "/certificates/RV-0000-0000-0000/revoke", { as: "admin", body: { reason: "Does not exist" } })).status, 404);

      const check = await call("GET", `/verify/${code}`);
      assert.strictEqual(check.json.data.status, "REVOKED");
      assert.ok(check.json.data.revokedAt);
      assert.ok(!JSON.stringify(check.json).includes("plagiarised"), "the reason stays private");

      const again = await asSelf("POST", `/opportunities/${OPP_DONE}/certificate`);
      assert.strictEqual(again.status, 200);
      assert.strictEqual(again.json.data.code, code, "revoked stays revoked: no fresh certificate");
      assert.ok(again.json.data.revokedAt);

      const portfolio = await asSelf("GET", `/students/${SID}/portfolio`);
      const done = portfolio.json.data.deliveries.find((d: { title: string }) => d.title === `${OPP_DONE} title`);
      assert.ok(!done.certificateCode);

      assert.ok(await activityEntries("CERTIFICATE_REVOKED", (e) => e.targetId === code && e.reason === "Work was plagiarised"), "logged with the reason");
    });
  });

  describe("T1: client feedback", () => {
    let token = "";

    it("POST /opportunities/:id/feedback-link: 401, 403 for students and roles without the permission", async () => {
      assert.strictEqual((await call("POST", `/opportunities/${OPP_DONE}/feedback-link`)).status, 401);
      assert.strictEqual((await asSelf("POST", `/opportunities/${OPP_DONE}/feedback-link`)).status, 403);
      for (const as of NOT_ISSUERS) assert.strictEqual((await call("POST", `/opportunities/${OPP_DONE}/feedback-link`, { as })).status, 403, as);
    });

    it("needs a confirmed delivery (409) on a real allocation (404)", async () => {
      assert.strictEqual((await call("POST", `/opportunities/${OPP_LIVE}/feedback-link`, { as: "analyst" })).status, 409);
      assert.strictEqual((await call("POST", `/opportunities/opp-test-trust-missing/feedback-link`, { as: "analyst" })).status, 404);
    });

    it("creates a long random one-time link, shown once and never logged", async () => {
      const res = await call("POST", `/opportunities/${OPP_DONE}/feedback-link`, { as: "analyst" });
      assert.strictEqual(res.status, 201);
      token = res.json.data.token;
      assert.match(token, /^[A-Za-z0-9_-]{43}$/);
      assert.strictEqual(res.json.data.path, `/feedback/${token}`);
      assert.strictEqual(res.json.data.summary.status, "PENDING");
      assert.ok(!("tokenHash" in res.json.data.summary));
      const log = await activityEntries("FEEDBACK_LINK_CREATED", (e) => e.targetId === OPP_DONE);
      assert.ok(log, "logged");
      assert.ok(!JSON.stringify(log).includes(token), "the token never reaches the log");
    });

    it("GET /opportunities/:id/feedback: the owner and staff, not another student; never the token", async () => {
      assert.strictEqual((await call("GET", `/opportunities/${OPP_DONE}/feedback`)).status, 401);
      assert.strictEqual((await call("GET", `/opportunities/${OPP_DONE}/feedback`, { as: "studentA" })).status, 403);
      const mine = await asSelf("GET", `/opportunities/${OPP_DONE}/feedback`);
      assert.strictEqual(mine.json.data.status, "PENDING");
      const staff = await call("GET", `/opportunities/${OPP_DONE}/feedback`, { as: "faculty" });
      assert.strictEqual(staff.status, 200);
      assert.ok(!JSON.stringify(staff.json).includes(token) && !JSON.stringify(staff.json).includes("tokenHash"));
    });

    it("GET /feedback/:token is public and shows what the client is rating; unknown links are 404", async () => {
      const res = await call("GET", `/feedback/${token}`);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.json.data.projectTitle, `${OPP_DONE} project`);
      assert.strictEqual(res.json.data.studentName, "Trust Tester");
      assert.ok(!JSON.stringify(res.json).match(/budget|5000|email|stu-test/i), "no money, email or ids");
      assert.strictEqual((await call("GET", `/feedback/${"x".repeat(43)}`)).status, 404);
      assert.strictEqual((await call("GET", "/feedback/short")).status, 404);
    });

    it("a new link stops the old one; a revoked link says so; revoking twice is 409", async () => {
      const reissued = await call("POST", `/opportunities/${OPP_DONE}/feedback-link`, { as: "coordinator" });
      assert.strictEqual(reissued.status, 201);
      assert.notStrictEqual(reissued.json.data.token, token);
      assert.strictEqual((await call("GET", `/feedback/${token}`)).status, 404, "the old link stopped working");
      token = reissued.json.data.token;

      assert.strictEqual((await call("DELETE", `/opportunities/${OPP_DONE}/feedback-link`, { as: "studentA" })).status, 403);
      assert.strictEqual((await call("DELETE", `/opportunities/${OPP_DONE}/feedback-link`, { as: "coordinator" })).status, 200);
      const closed = await call("GET", `/feedback/${token}`);
      assert.strictEqual(closed.status, 410);
      assert.strictEqual(closed.json.code, "FEEDBACK_LINK_REVOKED");
      assert.strictEqual((await call("POST", `/feedback/${token}`, { body: { quality: 5, communication: 5, reviewerName: "Asha Rao" } })).status, 410);
      assert.strictEqual((await call("DELETE", `/opportunities/${OPP_DONE}/feedback-link`, { as: "coordinator" })).status, 409);

      token = (await call("POST", `/opportunities/${OPP_DONE}/feedback-link`, { as: "admin" })).json.data.token;
      assert.strictEqual((await call("GET", `/feedback/${token}`)).status, 200, "a new link works again");
    });

    it("the client's answer is checked, accepted once, and closes the link", async () => {
      assert.strictEqual((await call("POST", `/feedback/${token}`, { body: { quality: 0, communication: 5, reviewerName: "Asha Rao" } })).status, 400);
      assert.strictEqual((await call("POST", `/feedback/${token}`, { body: { quality: 5, communication: 5 } })).status, 400);
      const sent = await call("POST", `/feedback/${token}`, { body: { quality: 5, communication: 4, reviewerName: "Asha Rao", reviewerRole: "Product lead", comment: "Clear, on time and easy to work with." } });
      assert.strictEqual(sent.status, 201);
      const twice = await call("POST", `/feedback/${token}`, { body: { quality: 1, communication: 1, reviewerName: "Someone else" } });
      assert.strictEqual(twice.status, 410);
      assert.strictEqual(twice.json.code, "FEEDBACK_ALREADY_SENT");
      assert.strictEqual((await call("GET", `/feedback/${token}`)).json.code, "FEEDBACK_ALREADY_SENT");

      const summary = await call("GET", `/opportunities/${OPP_DONE}/feedback`, { as: "coordinator" });
      assert.strictEqual(summary.json.data.status, "SUBMITTED");
      assert.strictEqual(summary.json.data.feedback.quality, 5, "the first answer stands");
      assert.strictEqual(summary.json.data.showOnPortfolio, false, "hidden until the student chooses");
      assert.strictEqual((await call("POST", `/opportunities/${OPP_DONE}/feedback-link`, { as: "analyst" })).status, 409, "no new link after an answer");
      assert.strictEqual((await call("DELETE", `/opportunities/${OPP_DONE}/feedback-link`, { as: "analyst" })).status, 409);
    });

    it("PATCH /opportunities/:id/feedback/consent: only the delivering student decides what the portfolio shows", async () => {
      const path = `/opportunities/${OPP_DONE}/feedback/consent`;
      assert.strictEqual((await call("PATCH", path, { body: { showOnPortfolio: true } })).status, 401);
      assert.strictEqual((await call("PATCH", path, { as: "coordinator", body: { showOnPortfolio: true } })).status, 403);
      assert.strictEqual((await call("PATCH", path, { as: "studentA", body: { showOnPortfolio: true } })).status, 403);
      assert.strictEqual((await asSelf("PATCH", path, { showOnPortfolio: "yes" })).status, 400);
      assert.strictEqual((await asSelf("PATCH", `/opportunities/${OPP_FRESH}/feedback/consent`, { showOnPortfolio: true })).status, 409, "no feedback yet");

      const portfolio = async () => (await asSelf("GET", `/students/${SID}/portfolio`)).json.data.deliveries.find((d: { title: string }) => d.title === `${OPP_DONE} title`);
      assert.ok(!(await portfolio()).clientFeedback, "hidden by default");
      assert.strictEqual((await asSelf("PATCH", path, { showOnPortfolio: true })).status, 200);
      const shown = (await portfolio()).clientFeedback;
      assert.deepStrictEqual(shown, { quality: 5, communication: 4, reviewerName: "Asha Rao", reviewerRole: "Product lead", comment: "Clear, on time and easy to work with." });
      assert.strictEqual((await asSelf("PATCH", path, { showOnPortfolio: false })).status, 200);
      assert.ok(!(await portfolio()).clientFeedback);
    });

    it("an expired link says so and can't be used; staff can send a new one", async () => {
      const first = await call("POST", `/opportunities/${OPP_FRESH}/feedback-link`, { as: "analyst" });
      await setFeedbackExpiryForTests(OPP_FRESH, new Date(Date.now() - 60000).toISOString());
      const open = await call("GET", `/feedback/${first.json.data.token}`);
      assert.strictEqual(open.status, 410);
      assert.strictEqual(open.json.code, "FEEDBACK_LINK_EXPIRED");
      const late = await call("POST", `/feedback/${first.json.data.token}`, { body: { quality: 5, communication: 5, reviewerName: "Asha Rao" } });
      assert.strictEqual(late.json.code, "FEEDBACK_LINK_EXPIRED");
      assert.strictEqual((await call("GET", `/opportunities/${OPP_FRESH}/feedback`, { as: "analyst" })).json.data.status, "EXPIRED");
      const next = await call("POST", `/opportunities/${OPP_FRESH}/feedback-link`, { as: "analyst" });
      assert.strictEqual((await call("GET", `/feedback/${next.json.data.token}`)).status, 200);
    });
  });
});
