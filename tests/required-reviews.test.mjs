// Runs the required-reviews core against merge box payloads captured from waterfausett/gh-toolkit-demo: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../gh-pr-review-toolkit.user.js", import.meta.url), "utf8");
const region = (name) => {
  const m = source.match(new RegExp(`// #region ${name}[^\\n]*\\n([\\s\\S]*?)// #endregion ${name}`));
  if (!m) throw new Error(`region ${name} not found`);
  return m[1];
};
const line = (name) => source.match(new RegExp(`^\\s*const ${name} = [\\s\\S]*?^  };$`, "m"))[0];
const core = new Function(
  `${line("codeownersRegex")}\n${line("parseCodeowners")}\n${region("required-reviews-core")}\nreturn { parseCodeowners, parseWaitingOn, reviewRequirement, codeOwnerGroups, ownerMatches, allowedMergeMethod, fastestPath, hasMergeConflict, unmatchedWaiting, stepsToUnblock, viewerStanding, leftAfterMine };`,
)();
const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/required-reviews/${name}`, import.meta.url), "utf8"));

const demoOwners = core.parseCodeowners("*               @waterfausett\n/src/tax.ts     @octocat\n/src/format.ts  @octocat\n");
const pr8Paths = ["src/format.ts", "src/invoice.ts", "src/tax.ts"];

test("reads the count and code-owner verdict from a waiting merge box", () => {
  const r = core.reviewRequirement(fixture("merge-box-waiting.json"));
  assert.equal(r.required, 1);
  assert.equal(r.approved, 0);
  assert.equal(r.requiresCodeowners, true);
  assert.equal(r.codeownersPending, true);
  assert.deepEqual(r.waitingOn, ["waterfausett"]);
});

test("approved merge box: nothing pending", () => {
  const r = core.reviewRequirement(fixture("merge-box-approved.json"));
  assert.equal(r.approved, 1);
  assert.equal(r.codeownersPending, false);
  assert.deepEqual(r.reasons, []);
});

test("no review rules gives null", () => {
  assert.equal(core.reviewRequirement({ mergeRequirements: { conditions: [{ type: "PULL_REQUEST_STATE", result: "PASSED" }] } }), null);
});

test("groups files by owner; owners GitHub isn't waiting on are not needed", () => {
  const groups = core.codeOwnerGroups({
    paths: pr8Paths,
    codeowners: demoOwners,
    mergeBox: fixture("merge-box-waiting.json"),
    reviewRequests: fixture("review-requests-waiting.json"),
  });
  const by = Object.fromEntries(groups.map((g) => [g.owners.join(), g]));
  assert.deepEqual(by.waterfausett.files, ["src/invoice.ts"]);
  assert.equal(by.waterfausett.status, "waiting");
  assert.deepEqual(by.waterfausett.requested, ["waterfausett"]);
  // @octocat has no write access, so GitHub ignores those lines.
  assert.deepEqual(by.octocat.files, ["src/format.ts", "src/tax.ts"]);
  assert.equal(by.octocat.status, "satisfied");
});

test("approval marks the owner's group approved", () => {
  const groups = core.codeOwnerGroups({ paths: pr8Paths, codeowners: demoOwners, mergeBox: fixture("merge-box-approved.json"), reviewRequests: {} });
  const mine = groups.find((g) => g.owners.includes("waterfausett"));
  assert.equal(mine.status, "approved");
  assert.deepEqual(mine.approvedBy, ["waterfausett"]);
});

test("without code owner rules, groups are optional", () => {
  const groups = core.codeOwnerGroups({ paths: ["src/invoice.ts"], codeowners: demoOwners, mergeBox: fixture("merge-box-no-codeowner.json"), reviewRequests: {} });
  // That merge box requires code owners but only waits on more reviews, so the code owner part is met.
  assert.equal(groups[0].status, "covered");
  assert.equal(core.codeOwnerGroups({ paths: ["src/invoice.ts"], codeowners: demoOwners, mergeBox: null })[0].status, "optional");
});

test("parses multi-owner waiting messages", () => {
  assert.deepEqual(core.parseWaitingOn("<div>Waiting on code owner review from alice, my-org/payments, and/or bob.</div>"), ["alice", "my-org/payments", "bob"]);
  assert.deepEqual(core.parseWaitingOn("<div>Waiting on code owner review from alice and/or @my-org/infra.</div>"), ["alice", "my-org/infra"]);
  assert.deepEqual(core.parseWaitingOn("<div>At least 1 approving review is required by reviewers with write access.</div>"), []);
});

test("team approvals count through onBehalfOf", () => {
  const owners = core.parseCodeowners("/pay/ @my-org/payments\n/infra/ @my-org/infra\n");
  const mergeBox = {
    pullRequest: {
      latestOpinionatedReviews: [{ state: "APPROVED", author: { login: "carol" }, onBehalfOf: [{ slug: "payments" }] }],
      pendingReviewRequests: [],
    },
    mergeRequirements: {
      conditions: [
        {
          type: "PULL_REQUEST_RULES",
          ruleRollups: [
            {
              message: "<div>Waiting on code owner review from my-org/infra.</div>",
              metadata: { requiredReviewers: 2, approvedReviewers: 1, requiresCodeowners: true, failureReasons: ["code_owner_review_required"] },
            },
          ],
        },
      ],
    },
  };
  const groups = core.codeOwnerGroups({ paths: ["pay/a.ts", "infra/b.tf"], codeowners: owners, mergeBox, reviewRequests: {} });
  assert.equal(groups.find((g) => g.owners[0] === "my-org/payments").status, "approved");
  const infra = groups.find((g) => g.owners[0] === "my-org/infra");
  assert.equal(infra.status, "waiting");
  assert.deepEqual(infra.requested, []);
});

test("team owner matches slug forms, not other orgs", () => {
  assert.equal(core.ownerMatches("my-org/payments", "payments"), true);
  assert.equal(core.ownerMatches("my-org/payments", "@My-Org/Payments"), true);
  assert.equal(core.ownerMatches("my-org/payments", "other/payments"), false);
  assert.equal(core.ownerMatches("alice", "alicia"), false);
});

test("picks an allowed merge method when merge commits are off", () => {
  const failed = { type: "PULL_REQUEST_MERGE_METHOD", result: "FAILED" };
  const actions = [{ name: "DIRECT_MERGE", mergeMethods: [{ name: "MERGE", allowableStatus: "DISALLOWED" }, { name: "SQUASH", isDefault: true, allowableStatus: "BLOCKED" }, { name: "REBASE", allowableStatus: "BLOCKED" }] }];
  assert.equal(core.allowedMergeMethod({ mergeRequirements: { conditions: [failed] }, pullRequest: { viewerMergeActions: actions } }), "SQUASH");
  assert.equal(core.allowedMergeMethod({ mergeRequirements: { conditions: [failed] }, pullRequest: {} }), "SQUASH");
  assert.equal(core.allowedMergeMethod(fixture("merge-box-waiting.json")), null);
});

test("spots merge conflicts, when GitHub skips the review rules", () => {
  const conflict = { type: "PULL_REQUEST_MERGE_CONFLICT_STATE", result: "FAILED" };
  assert.equal(core.hasMergeConflict({ mergeRequirements: { conditions: [conflict, { type: "PULL_REQUEST_RULES", result: "PASSED", ruleRollups: [] }] } }), true);
  assert.equal(core.hasMergeConflict({ mergeRequirements: { conditions: [{ ...conflict, result: "PASSED" }] } }), false);
  assert.equal(core.hasMergeConflict(fixture("merge-box-waiting.json")), false);
  assert.equal(core.hasMergeConflict(null), false);
});

test("leaves the PR author out of the owners who could approve", () => {
  const codeowners = core.parseCodeowners("*.js @alice @bob\n*.md @alice\n*.css @alice @org/web\n");
  const groups = core.codeOwnerGroups({ paths: ["a.js", "b.md", "c.css"], codeowners, mergeBox: null, reviewRequests: null, author: "Alice" });
  const by = (file) => groups.find((g) => g.files.includes(file));
  assert.deepEqual(by("a.js").owners, ["bob"]);
  assert.deepEqual(by("c.css").owners, ["org/web"]);
  assert.deepEqual(by("b.md").owners, []);
  assert.equal(by("b.md").onlyAuthor, true);
  assert.equal(by("a.js").onlyAuthor, undefined);
  const steps = core.fastestPath(groups);
  assert.equal(steps.flatMap((s) => s.groups).some((g) => g.onlyAuthor), false);
});

test("team approvals count when merge_box names the team by its display name", () => {
  const owners = core.parseCodeowners("/app/ @tr/coconext-app-code-owners\n/tab/ @tr/coconext-tabular-analysis-code-owners\n");
  const mergeBox = {
    pullRequest: {
      latestOpinionatedReviews: [{ id: 6250389386, state: "APPROVED", author: { login: "fereinaux" }, onBehalfOf: ["CoCoNext App Code Owners"] }],
      pendingReviewRequests: [],
    },
    mergeRequirements: {
      conditions: [
        {
          type: "PULL_REQUEST_RULES",
          ruleRollups: [
            {
              message: "<div>Waiting on code owner review from tr/coconext-tabular-analysis-code-owners.</div>",
              metadata: { requiredReviewers: 1, approvedReviewers: 0, requiresCodeowners: true, failureReasons: ["code_owner_review_required"] },
            },
          ],
        },
      ],
    },
  };
  const completedReviews = [
    { id: "6250389386", reviewer: { displayLogin: "fereinaux" }, onBehalfOfTeams: [{ displayLogin: "tr/coconext-app-code-owners", name: "CoCoNext App Code Owners" }] },
  ];
  const status = (reviewRequests, file) =>
    core.codeOwnerGroups({ paths: ["app/a.ts", "tab/b.ts"], codeowners: owners, mergeBox, reviewRequests }).find((g) => g.files.includes(file));
  assert.equal(status({ pendingReviewRequests: [], completedReviews }, "app/a.ts").status, "approved");
  assert.deepEqual(status({ pendingReviewRequests: [], completedReviews }, "app/a.ts").approvedBy, ["fereinaux"]);
  assert.equal(status({ pendingReviewRequests: [], completedReviews }, "tab/b.ts").status, "waiting");
  // Without review_requests, the slugified display name still matches.
  assert.equal(status(null, "app/a.ts").status, "approved");
});

test("matches team requests by their org/slug login", () => {
  const owners = core.parseCodeowners("/ops/ @tr/coconxt-devops\n/orch/ @tr/coco-file-orchestration\n");
  const mergeBox = { pullRequest: { latestOpinionatedReviews: [], pendingReviewRequests: [{ reviewer: { login: "tr/coconxt-devops", name: "coconxt-devops", type: "TEAM" }, isCodeOwner: true }] }, mergeRequirements: { conditions: [] } };
  const groups = core.codeOwnerGroups({ paths: ["ops/a.yaml", "orch/b.py"], codeowners: owners, mergeBox, reviewRequests: {} });
  assert.deepEqual(groups.find((g) => g.owners[0] === "tr/coconxt-devops").requested, ["tr/coconxt-devops"]);
  assert.deepEqual(groups.find((g) => g.owners[0] === "tr/coco-file-orchestration").requested, []);
});

test("fastest path: one team clears five groups, one of six people clears the last", () => {
  const agents = "tr/coconext-agents-code-owners";
  const people = ["jduprey", "joshschmidttr", "kristinkonselatr", "cogweh", "vassiltr", "andreivoinovtr"];
  const g = (owners, n) => ({ owners, files: Array.from({ length: n }, (_, i) => `${owners[0]}/${i}`) });
  const groups = [
    g([agents], 38),
    g([agents, "tr/coconxt-devops"], 4),
    g([agents, "tr/coconext-agent-harness-code-owners"], 2),
    g([agents, "tr/lit-drafting-agent-code-owners"], 1),
    g(people, 1),
    g([agents, "tr/coco-next-extending", "tr/coconext-agent-harness-code-owners"], 1),
  ];
  const steps = core.fastestPath(groups);
  assert.equal(steps.length, 2);
  assert.deepEqual(steps[0].owners, [agents]);
  assert.equal(steps[0].groups.length, 5);
  assert.deepEqual(steps[1].owners, people);
  assert.equal(steps[1].groups.length, 1);
});

test("fastest path: interchangeable owners are listed together", () => {
  const steps = core.fastestPath([{ owners: ["alice", "bob"], files: ["a"] }]);
  assert.deepEqual(steps, [{ owners: ["alice", "bob"], groups: [{ owners: ["alice", "bob"], files: ["a"] }] }]);
  assert.deepEqual(core.fastestPath([]), []);
});

test("fastest path: falls back to greedy past the exact limit", () => {
  const groups = Array.from({ length: 6 }, (_, i) => ({ owners: [`u${i}`], files: [`f${i}`] }));
  const steps = core.fastestPath(groups, 2);
  assert.equal(steps.length, 6);
  assert.equal(new Set(steps.flatMap((s) => s.groups)).size, 6);
});

test("an owner GitHub waits on that no open group names is still needed", () => {
  // The toolkit's CODEOWNERS view can drift from GitHub's (default branch vs base, pattern quirks); GitHub's list wins.
  const owners = core.parseCodeowners("/orch/ @tr/coco-file-orchestration\n");
  const mergeBox = {
    pullRequest: { latestOpinionatedReviews: [], pendingReviewRequests: [] },
    mergeRequirements: {
      conditions: [
        {
          type: "PULL_REQUEST_RULES",
          ruleRollups: [
            {
              message: "<div>At least 1 approving review is required by reviewers with write access. Waiting on code owner review from tr/coconext-agents-code-owners.</div>",
              metadata: { requiredReviewers: 1, approvedReviewers: 0, requiresCodeowners: true, failureReasons: ["code_owner_review_required"] },
            },
          ],
        },
      ],
    },
  };
  const requirement = core.reviewRequirement(mergeBox);
  const groups = core.codeOwnerGroups({ paths: ["orch/a.py"], codeowners: owners, mergeBox, reviewRequests: {} });
  assert.equal(groups[0].status, "satisfied");
  assert.deepEqual(core.unmatchedWaiting(requirement, groups), ["tr/coconext-agents-code-owners"]);
  const waiting = [{ owners: ["tr/coconext-agents-code-owners"], files: ["x"], status: "waiting" }];
  assert.deepEqual(core.unmatchedWaiting(requirement, waiting), []);
  assert.deepEqual(core.unmatchedWaiting(null, groups), []);
  const steps = core.stepsToUnblock(requirement, groups);
  assert.equal(steps.length, 1);
  assert.deepEqual(steps[0].owners, ["tr/coconext-agents-code-owners"]);
  assert.equal(steps[0].fromGitHub, true);
});

test("a dir/* pattern matches only files directly in that directory", () => {
  const owners = core.parseCodeowners("* @everyone\ndocs/* @docs-team\n/apps/ @apps-team\n");
  const owner = (path) => owners.findLast((r) => r.re.test(path)).owners[0];
  assert.equal(owner("docs/intro.md"), "docs-team");
  assert.equal(owner("docs/deep/page.md"), "everyone");
  assert.equal(owner("apps/web/main.ts"), "apps-team");
});

test("a standing changes request is reported even when every approval is in", () => {
  const box = fixture("merge-box-approved.json");
  box.pullRequest.latestOpinionatedReviews.push(
    { id: 1, authorCanPushToRepository: true, author: { login: "Alice" }, onBehalfOf: [], state: "CHANGES_REQUESTED" },
    { id: 2, authorCanPushToRepository: false, author: { login: "outsider" }, onBehalfOf: [], state: "CHANGES_REQUESTED" },
  );
  const r = core.reviewRequirement(box);
  assert.deepEqual(r.changesBy, ["alice"]);
  assert.equal(r.codeownersPending, false);
});

test("approved merge box: rules pass, no changes requested", () => {
  const r = core.reviewRequirement(fixture("merge-box-approved.json"));
  assert.equal(r.unmet, false);
  assert.deepEqual(r.changesBy, []);
  assert.equal(core.reviewRequirement(fixture("merge-box-no-codeowner.json")).unmet, true);
});

test("viewer standing: the author's approval never counts, and admins can bypass", () => {
  const s = core.viewerStanding({ pullRequest: { viewerDidAuthor: true, viewerCanDismissReviews: true, viewerCanAdminBypassMergeRequirements: true } }, "waterfausett");
  assert.deepEqual(s, { author: true, approved: false, canApprove: false, canBypass: true });
});

test("viewer standing: write access counts until the viewer has approved", () => {
  const mergeBox = (reviews) => ({ pullRequest: { viewerDidAuthor: false, viewerCanDismissReviews: true, latestOpinionatedReviews: reviews } });
  assert.equal(core.viewerStanding(mergeBox([]), "alice").canApprove, true);
  const done = core.viewerStanding(mergeBox([{ state: "APPROVED", author: { login: "Alice" } }]), "alice");
  assert.equal(done.approved, true);
  assert.equal(done.canApprove, false);
  assert.equal(core.viewerStanding(mergeBox([{ state: "CHANGES_REQUESTED", author: { login: "alice" } }]), "alice").canApprove, true);
  assert.equal(core.viewerStanding({ pullRequest: { viewerCanDismissReviews: false } }, "alice").canApprove, false);
  assert.equal(core.viewerStanding(undefined, "alice").canApprove, false);
});

test("left after mine: what the viewer's approval leaves", () => {
  // One approval from anyone with write access, and the viewer has it.
  assert.equal(core.leftAfterMine({ short: 1, ownersNeeded: 0, clearsAll: false, canApprove: true }), 0);
  assert.equal(core.leftAfterMine({ short: 2, ownersNeeded: 0, clearsAll: false, canApprove: true }), 1);
  // A code owner approval is still needed and the viewer isn't one.
  assert.equal(core.leftAfterMine({ short: 1, ownersNeeded: 1, clearsAll: false, canApprove: true }), 1);
  assert.equal(core.leftAfterMine({ short: 2, ownersNeeded: 1, clearsAll: false, canApprove: true }), 1);
  // The viewer's approval clears every waiting group.
  assert.equal(core.leftAfterMine({ short: 1, ownersNeeded: 1, clearsAll: true, canApprove: false }), 0);
  assert.equal(core.leftAfterMine({ short: 2, ownersNeeded: 1, clearsAll: true, canApprove: true }), 1);
  // No write access and no group of theirs: their approval doesn't count.
  assert.equal(core.leftAfterMine({ short: 1, ownersNeeded: 0, clearsAll: false, canApprove: false }), null);
});
