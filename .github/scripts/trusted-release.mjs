import { execFileSync } from "node:child_process";
import { writeFileSync, readFileSync } from "node:fs";
import { branchOwner } from "./guard.mjs";
import { classifyMainMerge, isLockedDataFix, isMainSync, isProductionRelease } from "./release-rules.mjs";
import { verifyModules } from "../../.ai/bin/batch-state.mjs";

const repository = process.env.GITHUB_REPOSITORY;
const maintainer = process.env.MAINTAINER_GITHUB_LOGIN;
const fullSha = /^[a-f0-9]{40}$/;

function requireEvidence(condition, reason) {
  if (!condition) throw new Error(reason);
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", timeout: 30000 }).trim();
}

function api(endpoint, paginate = false) {
  const args = ["api", "--method", "GET", "repos/" + repository + "/" + endpoint];
  if (paginate) args.push("--paginate", "--slurp");
  return JSON.parse(execFileSync("gh", args, { encoding: "utf8", timeout: 30000 }));
}

function hasRunEvidence(run, name) {
  if (!run?.id) return false;
  return api("actions/runs/" + run.id + "/artifacts?per_page=100", true)
    .flatMap((page) => page.artifacts).some((artifact) => artifact.name === name);
}

function isMaintainer(login) {
  return typeof maintainer === "string" && maintainer.length > 0 && login === maintainer;
}

// True when this exact blob is one of the versions of the path that main has had.
function blobOnMain(path, blob) {
  return git("rev-list", "origin/main", "--", path).split("\n").filter(Boolean).some((commit) => {
    try {
      return git("rev-parse", commit + ":" + path) === blob;
    } catch {
      return false;
    }
  });
}

function syncChanges(parent, sha) {
  return git("diff", "--name-status", "--no-renames", parent, sha).split("\n").filter(Boolean).map((line) => {
    const [status, path] = line.split("\t");
    const entry = status === "D" ? "" : git("ls-tree", sha, "--", path);
    const [mode, , blob] = entry.split(/[ \t]/);
    return [status, path, blob, mode];
  });
}

// Maintainer-reviewed foundation repairs. Each entry covers exactly one pull request head and its listed paths.
// PR 96: front-end overhaul (background dye trail, storefront layout and Playground, pill buttons and region menu, regional galleries).
const approvedFoundationRepairs = new Map([[96, {
  branch: "fix/foundation-23",
  reviewedBase: "84d5f0158b50e9c9dec74659ae8da2da93a62f73",
  reviewedHead: "8be30585fe3dd34c327af8cb5e4b8bbe7ca7a80f",
  evidenceHead: "ac60e7c6b006944db526fb384dac3326f0a1f1af", // PR 99 ran the full suite with the reviewed repair in its history.
  paths: [
    "docs/decisions/foundation.md",
    "docs/decisions/storefront.md",
    "docs/decisions/visual-fx.md",
    "e2e/features/storefront/gallery.spec.ts",
    "e2e/features/storefront/page-metadata.spec.ts",
    "e2e/features/storefront/playground.spec.ts",
    "e2e/features/visual-fx/effects.spec.ts",
    "public/fixtures/visual-fx/README.md",
    "public/fixtures/visual-fx/linen-tile.webp",
    "public/gallery/cn/01.webp",
    "public/gallery/cn/02.webp",
    "public/gallery/cn/03.webp",
    "public/gallery/cn/04.webp",
    "public/gallery/cn/05.webp",
    "public/gallery/cn/06.webp",
    "public/gallery/cn/07.webp",
    "public/gallery/cn/08.webp",
    "public/gallery/cn/09.webp",
    "public/gallery/cn/10.webp",
    "public/gallery/eu/01.webp",
    "public/gallery/eu/02.webp",
    "public/gallery/eu/03.webp",
    "public/gallery/eu/04.webp",
    "public/gallery/eu/05.webp",
    "public/gallery/eu/06.webp",
    "public/gallery/eu/07.webp",
    "public/gallery/eu/08.webp",
    "public/gallery/eu/09.webp",
    "public/gallery/eu/10.webp",
    "public/gallery/latam/01.webp",
    "public/gallery/latam/02.webp",
    "public/gallery/latam/03.webp",
    "public/gallery/latam/04.webp",
    "public/gallery/latam/05.webp",
    "public/gallery/latam/06.webp",
    "public/gallery/latam/07.webp",
    "public/gallery/latam/08.webp",
    "public/gallery/latam/09.webp",
    "public/gallery/latam/10.webp",
    "public/gallery/me/01.webp",
    "public/gallery/me/02.webp",
    "public/gallery/me/03.webp",
    "public/gallery/me/04.webp",
    "public/gallery/me/05.webp",
    "public/gallery/me/06.webp",
    "public/gallery/me/07.webp",
    "public/gallery/me/08.webp",
    "public/gallery/me/09.webp",
    "public/gallery/me/10.webp",
    "public/gallery/us/01.webp",
    "public/gallery/us/02.webp",
    "public/gallery/us/03.webp",
    "public/gallery/us/04.webp",
    "public/gallery/us/05.webp",
    "public/gallery/us/06.webp",
    "public/gallery/us/07.webp",
    "public/gallery/us/08.webp",
    "public/gallery/us/09.webp",
    "public/gallery/us/10.webp",
    "public/playground/cn/cn-01-indigo.webp",
    "public/playground/cn/cn-01-source.webp",
    "public/playground/cn/cn-07-indigo.webp",
    "public/playground/cn/cn-07-source.webp",
    "public/playground/cn/cn-08-indigo.webp",
    "public/playground/cn/cn-08-source.webp",
    "public/playground/cn/cn-10-indigo.webp",
    "public/playground/cn/cn-10-source.webp",
    "public/playground/cn/cn-naiwa-indigo.webp",
    "public/playground/cn/cn-naiwa-source.webp",
    "public/playground/eu/eu-02-indigo.webp",
    "public/playground/eu/eu-02-source.webp",
    "public/playground/eu/eu-04-indigo.webp",
    "public/playground/eu/eu-04-source.webp",
    "public/playground/eu/eu-06-indigo.webp",
    "public/playground/eu/eu-06-source.webp",
    "public/playground/eu/eu-08-indigo.webp",
    "public/playground/eu/eu-08-source.webp",
    "public/playground/eu/eu-09-indigo.webp",
    "public/playground/eu/eu-09-source.webp",
    "public/playground/latam/latam-01-indigo.webp",
    "public/playground/latam/latam-01-source.webp",
    "public/playground/latam/latam-03-indigo.webp",
    "public/playground/latam/latam-03-source.webp",
    "public/playground/latam/latam-06-indigo.webp",
    "public/playground/latam/latam-06-source.webp",
    "public/playground/latam/latam-07-indigo.webp",
    "public/playground/latam/latam-07-source.webp",
    "public/playground/latam/latam-10-indigo.webp",
    "public/playground/latam/latam-10-source.webp",
    "public/playground/me/me-02-indigo.webp",
    "public/playground/me/me-02-source.webp",
    "public/playground/me/me-04-indigo.webp",
    "public/playground/me/me-04-source.webp",
    "public/playground/me/me-05-indigo.webp",
    "public/playground/me/me-05-source.webp",
    "public/playground/me/me-07-indigo.webp",
    "public/playground/me/me-07-source.webp",
    "public/playground/me/me-09-indigo.webp",
    "public/playground/me/me-09-source.webp",
    "public/playground/us/us-01-indigo.webp",
    "public/playground/us/us-01-source.webp",
    "public/playground/us/us-02-indigo.webp",
    "public/playground/us/us-02-source.webp",
    "public/playground/us/us-03-indigo.webp",
    "public/playground/us/us-03-source.webp",
    "public/playground/us/us-04-indigo.webp",
    "public/playground/us/us-04-source.webp",
    "public/playground/us/us-05-indigo.webp",
    "public/playground/us/us-05-source.webp",
    "src/app/[region]/(legal)/privacy/page.tsx",
    "src/app/[region]/(legal)/report/page.tsx",
    "src/app/[region]/(legal)/returns/page.tsx",
    "src/app/[region]/(legal)/terms/page.tsx",
    "src/app/[region]/contact/page.tsx",
    "src/app/[region]/page.tsx",
    "src/app/[region]/products/[slug]/page.tsx",
    "src/app/[region]/products/page.tsx",
    "src/app/globals.css",
    "src/features/foundation/messages/ar.json",
    "src/features/foundation/messages/en.json",
    "src/features/foundation/messages/es.json",
    "src/features/foundation/messages/zh-Hant.json",
    "src/features/foundation/messages/zh.json",
    "src/features/foundation/navigation.tsx",
    "src/features/storefront/catalog.ts",
    "src/features/storefront/copy.ts",
    "src/features/storefront/gallery.ts",
    "src/features/storefront/language.test.ts",
    "src/features/storefront/language.ts",
    "src/features/storefront/legal-page.tsx",
    "src/features/storefront/links.tsx",
    "src/features/storefront/messages/ar.json",
    "src/features/storefront/messages/en.json",
    "src/features/storefront/messages/es.json",
    "src/features/storefront/messages/zh-Hant.json",
    "src/features/storefront/messages/zh.json",
    "src/features/storefront/page-metadata.ts",
    "src/features/storefront/playground-api.ts",
    "src/features/storefront/playground-client.tsx",
    "src/features/storefront/playground-data.ts",
    "src/features/storefront/playground.css",
    "src/features/storefront/playground.test.ts",
    "src/features/storefront/playground.tsx",
    "src/features/storefront/presentation.ts",
    "src/features/storefront/price.ts",
    "src/features/storefront/product-list.tsx",
    "src/features/storefront/region-gallery.tsx",
    "src/features/storefront/showcase.css",
    "src/features/storefront/slots.tsx",
    "src/features/visual-fx/dye-sprites.ts",
    "src/features/visual-fx/hero-dye.tsx",
    "src/features/visual-fx/slots.tsx",
    "src/features/visual-fx/visual-fx.css",
  ],
}]]);

function isApprovedFoundationRepair(pr, parent, merged) {
  const reviewed = approvedFoundationRepairs.get(pr.number);
  if (!reviewed || pr.head.ref !== reviewed.branch || pr.head.sha !== reviewed.reviewedHead ||
      !isMaintainer(pr.merged_by?.login ?? api("pulls/" + pr.number).merged_by?.login)) return false;
  // These approvals cover only the reviewed patches. The normal module guard does not own those paths.
  const { reviewedBase, reviewedHead, evidenceHead, paths } = reviewed;
  if (git("merge-base", parent, reviewedHead) !== reviewedBase ||
      git("diff", "--name-only", "--no-renames", parent, merged) !== paths.join("\n") ||
      git("ls-tree", merged, "--", ...paths) !== git("ls-tree", reviewedHead, "--", ...paths)) return false;
  requireEvidence(fullSha.test(evidenceHead), "Missing full evidence head for foundation repair " + pr.number);
  // A squash-merged evidence head may no longer have a branch of its own.
  try {
    git("cat-file", "-e", evidenceHead + "^{commit}");
  } catch {
    git("fetch", "--no-tags", "--no-write-fetch-head", "origin", evidenceHead);
  }
  requireEvidence(git("merge-base", merged, evidenceHead) === merged,
    "Foundation repair merge must be an ancestor of its evidence head");
  requireEvidence(
    git("--literal-pathspecs", "ls-tree", "--full-tree", evidenceHead, "--", ...paths) ===
      git("--literal-pathspecs", "ls-tree", "--full-tree", merged, "--", ...paths),
    "Foundation repair evidence must match all reviewed paths");
  return true;
}

function readReviews(pr, head) {
  return api("pulls/" + pr.number + "/reviews?per_page=100", true).flat()
    .filter((review) => review.commit_id === head && isMaintainer(review.user?.login)).at(-1)?.state === "APPROVED";
}

function hasTrustedSchemaStatus(sha) {
  const incoming = api("commits/" + sha + "/statuses?per_page=100", true).flat()
    .find((status) => status.context === "integration-schema" && status.creator?.login === "github-actions[bot]");
  const prefix = "https://github.com/" + repository + "/actions/runs/";
  const id = incoming?.target_url?.startsWith(prefix) ? incoming.target_url.slice(prefix.length) : undefined;
  if (incoming?.state !== "success" || !/^\d+$/.test(id ?? "")) return false;
  const run = api("actions/runs/" + id);
  return run.repository?.full_name === repository && run.head_branch === "main" && run.event === "workflow_run" &&
    run.path?.split("@")[0] === ".github/workflows/migrate-integration.yml" && run.conclusion === "success";
}

function releasesThrough(target, requireChecks = true) {
  requireEvidence(fullSha.test(target), "Provide a full integration SHA");
  const chain = git("rev-list", "--first-parent", "origin/integration").split("\n");
  requireEvidence(chain.includes(target), "SHA must be on the integration first-parent chain");
  const ordered = chain.slice(chain.indexOf(target)).reverse();
  const releases = [];
  for (const sha of ordered) {
    const prs = api("commits/" + sha + "/pulls?per_page=100", true).flat();
    const pr = prs.find((candidate) => candidate.merged_at && candidate.merge_commit_sha === sha);
    if (!releases.length) {
      if (!pr || pr.base.ref !== "main" || pr.head.ref !== "stage-0") continue;
      requireEvidence(pr.head.repo?.full_name === repository && isMaintainer(pr.merged_by?.login ?? api("pulls/" + pr.number).merged_by?.login),
        "The maintainer must merge the bootstrap stage-0 PR");
      releases.push({ sha, owner: "foundation", reviewedSha: pr.head.sha });
      continue;
    }
    const fields = git("rev-list", "--parents", "-n", "1", sha).split(" ");
    if (!pr && fields.length === 2) {
      const paths = git("diff", "--name-only", fields[1], sha).split("\n");
      const trustedFiles = new Set([".github/workflows/guard.yml", ".github/scripts/trusted-release.mjs"]);
      // Recognize the maintainer's protected-main guard update mirrored to integration.
      if (paths.length && paths.every((path) => trustedFiles.has(path)) &&
          git("rev-list", "--first-parent", "origin/main").split("\n").includes(sha)) {
        releases.push({ sha, owner: "none" });
        continue;
      }
    }
    // Recognize a maintainer-merged main pull request that was fast-forwarded into integration.
    // Without migration or generated type changes it is owner "none". A fix/foundation-N branch may
    // also add new foundation migrations (owner "foundation"); those still pass the additive-SQL
    // validator, and the generated types are synchronised by a separate types-only pull request.
    if (fields.length === 3 && pr?.base.ref === "main" && pr.head.repo?.full_name === repository &&
        isMaintainer(pr.merged_by?.login ?? api("pulls/" + pr.number).merged_by?.login) &&
        git("rev-list", "--first-parent", "origin/main").split("\n").includes(sha)) {
      const owner = classifyMainMerge(pr.head.ref, git("diff", "--name-status", "--no-renames", fields[1], sha)
        .split("\n").filter(Boolean).map((line) => line.split("\t")));
      if (owner) {
        // "types": the committed types are frozen and must equal what the trusted rehearsal generated for this release.
        releases.push({ sha, owner: owner === "types" ? "none" : owner, typeSync: owner === "types" });
        continue;
      }
    }
    requireEvidence(fields.length === 2 && pr?.base.ref === "integration" && pr.head.repo?.full_name === repository,
      "Expected a single squash-merged pull request for " + sha);
    const branch = pr.head.ref;
    const modules = verifyModules(JSON.parse(git("show", fields[1] + ":docs/modules.json")).modules);
    const candidate = branchOwner(branch);
    const owner = candidate !== "foundation" && modules.some(({ id }) => id === candidate) ? candidate : undefined;
    const report = /^report\/\d{4}-\d{2}-\d{2}$/.test(branch);
    const skinPaths = ["DESIGN.md", "src/app/globals.css", "src/app/layout.tsx", "src/app/page.tsx"];
    const skin = /^skin\/[\w-]+$/.test(branch) &&
      isMaintainer(pr.merged_by?.login ?? api("pulls/" + pr.number).merged_by?.login) &&
      git("diff", "--name-only", "--no-renames", fields[1], sha).split("\n").every(path => skinPaths.includes(path));
    const auxiliary = report || skin;
    const typeSync = /^fix\/foundation-[1-9][0-9]*$/.test(branch) &&
      isMaintainer(pr.merged_by?.login ?? api("pulls/" + pr.number).merged_by?.login) &&
      git("diff", "--name-status", fields[1], sha) === "M\tsrc/lib/database.types.ts";
    const lockedDataFix = isMaintainer(pr.merged_by?.login ?? api("pulls/" + pr.number).merged_by?.login) &&
      isLockedDataFix(branch, git("diff", "--name-status", "--no-renames", fields[1], sha));
    const mainSync = isMaintainer(pr.merged_by?.login ?? api("pulls/" + pr.number).merged_by?.login) &&
      isMainSync(branch, syncChanges(fields[1], sha), blobOnMain);
    const foundationRepair = isApprovedFoundationRepair(pr, fields[1], sha);
    requireEvidence(owner || auxiliary || typeSync || lockedDataFix || mainSync || foundationRepair, "Unrecognised integration merge " + sha);
    if (requireChecks && !typeSync && !lockedDataFix && !mainSync && !hasTrustedSchemaStatus(sha)) {
      const head = foundationRepair ? approvedFoundationRepairs.get(pr.number).evidenceHead : pr.head.sha;
      requireEvidence(fullSha.test(head), "Missing reviewed pull request head");
      // Named checks apply to the selected evidence head. The target guard
      // stamps ordinary PR heads with its trusted workflow run URL.
      const statuses = api("commits/" + head + "/statuses?per_page=100", true).flat();
      const checkRuns = api("commits/" + head + "/check-runs?filter=latest&per_page=100", true).flatMap((page) => page.check_runs);
      const guard = foundationRepair ? undefined : statuses.find((status) => status.context === "guard");
      const trustedUrl = new RegExp("^https://github\\.com/" + repository.replaceAll(".", "\\.") + "/actions/runs/(\\d+)$");
      const guardRunId = trustedUrl.exec(guard?.target_url ?? "")?.[1];
      const guardRun = guardRunId && api("actions/runs/" + guardRunId);
      const trustedGuard = guard?.state === "success" && guard.creator?.login === "github-actions[bot]" &&
        guardRun?.path?.split("@")[0] === ".github/workflows/guard.yml" &&
        guardRun.event === "pull_request_target" && guardRun.conclusion === "success" &&
        guardRun.repository?.full_name === repository && hasRunEvidence(guardRun, "guard-" + head);
      requireEvidence((foundationRepair || skin || trustedGuard) &&
        checkRuns.some((run) => run.name === "verify" && run.head_sha === head &&
          run.app?.slug === "github-actions" && run.conclusion === "success"),
      "Missing trusted guard and verify on " + head);
      const e2e = statuses.find((status) => status.context === "e2e");
      const e2eRunId = trustedUrl.exec(e2e?.target_url ?? "")?.[1];
      const e2eRun = e2eRunId && api("actions/runs/" + e2eRunId);
      requireEvidence(e2e?.state === "success" && e2e.creator?.login === "github-actions[bot]" &&
        e2eRun?.path?.split("@")[0] === ".github/workflows/e2e-status.yml" &&
        e2eRun.event === "workflow_run" && e2eRun.conclusion === "success" && hasRunEvidence(e2eRun, "e2e-" + head) &&
        statuses.find((status) => status.context === "Vercel" && status.creator?.login === "vercel[bot]")?.state === "success",
      "Missing trusted E2E or Vercel result on " + head);
    }
    releases.push({ sha, owner: owner ?? "none", typeSync });
  }
  requireEvidence(releases.length && releases.at(-1).sha === target, "Cannot identify reviewed integration baseline");
  return releases;
}

function verifySignal(event, workflowName, filename, trigger) {
  const run = event.workflow_run;
  const workflow = api("actions/workflows/" + workflowName);
  requireEvidence(run && event.repository?.full_name === repository &&
    run.repository?.full_name === repository && run.head_repository?.full_name === repository &&
    run.workflow_id === workflow.id && run.path?.split("@")[0] === ".github/workflows/" + filename &&
    run.event === trigger && fullSha.test(run.head_sha), "Reject untrusted workflow signal");
  return run;
}

function manual(event) {
  const { mode, ref, pull_request: value } = event.inputs ?? {};
  requireEvidence(process.env.GITHUB_REF === "refs/heads/main" && isMaintainer(process.env.GITHUB_ACTOR) &&
    isMaintainer(process.env.GITHUB_TRIGGERING_ACTOR), "Start manual migrations from protected main as the maintainer");
  requireEvidence(fullSha.test(ref) && /^[1-9]\d*$/.test(value), "Enter the reviewed full SHA and PR number");
  const pr = api("pulls/" + value);
  if (mode === "production") {
    // A merged main release pull request (for example integration or a release branch merged by the maintainer).
    let containedInMerge = false;
    try {
      git("merge-base", "--is-ancestor", ref, pr.merge_commit_sha ?? "");
      containedInMerge = true;
    } catch {
      containedInMerge = false;
    }
    requireEvidence(isProductionRelease({
      pr, ref, maintainer, repository, reviewedSha: process.env.REVIEWED_SHA, containedInMerge,
    }), "Use a maintainer-merged main pull request that contains this independently confirmed SHA");
    const statuses = api("commits/" + ref + "/statuses?per_page=100", true).flat();
    requireEvidence(hasTrustedSchemaStatus(ref), "Test schema must already be green on this SHA");
    const checks = statuses.find((status) => status.context === "e2e");
    requireEvidence(checks?.state === "success" && checks.creator?.login === "github-actions[bot]", "E2E must already be green on this SHA");
    return releasesThrough(ref);
  }
  requireEvidence(pr.base.ref === "main" && pr.head.repo?.full_name === repository,
    "Select the in-repository pull request targeting main");
  if (mode === "bootstrap-test") {
    requireEvidence(pr.head.ref === "stage-0" && pr.head.sha === ref && pr.state === "open", "Select the exact stage-0 PR head");
    requireEvidence(process.env.REVIEWED_SHA === ref, "The maintainer must independently confirm this exact SHA");
    return [{ sha: ref, owner: "foundation", reviewedBootstrap: true }];
  }
  throw new Error("Select a supported manual migration mode");
}

try {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const mode = process.argv[2];
  let releases;
  if (mode === "manual") releases = manual(event);
  else if (mode === "integration") {
    const run = verifySignal(event, "integration-merged.yml", "integration-merged.yml", "push");
    requireEvidence(run.head_branch === "integration" && run.conclusion === "success", "Integration signal must be a successful integration push");
    const newest = git("rev-parse", "origin/integration");
    // Reconcile queued signals against current first-parent history. Concurrency queues
    // can collapse pending signals, so a single run publishes evidence for all seen SHAs.
    releases = releasesThrough(newest);
    requireEvidence(releases.some(({ sha }) => sha === run.head_sha), "Signal SHA is not in the accepted merge chain");
  } else throw new Error("Select an explicit release verification mode");
  writeFileSync("verified-releases.json", JSON.stringify(releases, null, 2) + "\n");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
