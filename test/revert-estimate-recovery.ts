/** Prove forward retry, foreign identity, revision and host-contract regressions in disposable copies. */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { withRevertWorkspace, proveSourceReverts, writeRevertReport, revertEnvironment, runRevertTests, assertFixed } from "./support/revert-proof.ts";

await withRevertWorkspace("linear-recovery-revert-", ["test/native-reference.ts", "test/estimate-units.test.ts", "test/smoke.test.ts", "manifest.json", "package.json", "package-lock.json"], async (source, scratch, checkoutUnchanged) => {
  const original = await readFile(join(source, "index.ts"), "utf8");
  const mutants = [
    { name: "deleted identities are adopted without explicit native restore", pattern: "historical and malformed deletion", failure: "AssertionError",
      before: "if (!before || !entry.match && (before.document !== null || before.version !== 0))",
      after: "if (!before || !entry.match && before.document !== null)" },
    { name: "an applied item is misreported as skipped after observer failure", pattern: "forward create lineages", failure: "AssertionError",
      before: 'if (outcome) { outcome.code = "import_observer_failed";',
      after: 'if (outcome) { outcome.action = "skipped"; outcome.code = "import_failed";' },
    { name: "dependent update ignores its immediate revision fence", pattern: "forward retry revalidates", failure: "AssertionError",
      before: 'current = await observeEstimateTarget(pmRoot, id);\n      if (current.revision !== expected) {',
      after: 'current = await observeEstimateTarget(pmRoot, id);\n      if (false) {' },
    { name: "fresh retry loses the earlier declared conversion", pattern: "a peer revision cannot", failure: "AssertionError",
      before: "options.estimateMapping, previousTags,", after: "options.estimateMapping, undefined," },
    { name: "missing revision silently adopts a newer native target", pattern: "missing planning revisions", failure: "requires a paired revision",
      before: "const expected = entry.match?.id ? revisions.get(id) : before?.version ? undefined : before?.revision;",
      after: "const expected = revisions.get(id) ?? before?.revision;" },
    { name: "estimate ignore bypasses the shared forward writer", pattern: "estimate ignore mappings", failure: "AssertionError",
      before: "const applied = await importEstimateBatch",
      after: 'const applied = prepared.every((entry) => !readLinearEstimate(entry.tags).contract) ? { synced: 0, created: 0, updated: 0, skipped: prepared.length, team: options.team, issues: [], importResults: [] } : await importEstimateBatch' },
    { name: "foreign unreadable history aborts independent targets", pattern: "historical and malformed deletion", failure: "history_json_invalid",
      before: "try { return await observeEstimateTarget(pmRoot, id); } catch { return undefined; }",
      after: "return await observeEstimateTarget(pmRoot, id);" },
    { name: "provider bounds incorrectly narrow SDK native identities", pattern: "forward producers and validators", failure: "estimate_input_invalid",
      before: "const before = await observeEstimateCandidate(pmRoot, id);",
      after: 'if (id.length > 128) throw new LinearEstimateRefusal("estimate_input_invalid", "Keep SDK-native identities within their native domain."); const before = await observeEstimateCandidate(pmRoot, id);' },
  ];
  const variables = revertEnvironment(scratch);
  await writeFile(join(scratch, "index.ts"), original);
  const results = await proveSourceReverts(scratch, mutants.map((m) => ({ ...m, failure: new RegExp(m.failure, "i") })), ["test/estimate-units.test.ts"]);
  await writeFile(join(scratch, "index.ts"), original);
  for (const file of ["manifest.json", "package.json", "package-lock.json"]) {
    const value = JSON.parse(await readFile(join(scratch, file), "utf8")) as {
      pm_min_version?: string; peerDependencies?: Record<string, string>;
      packages?: Record<string, { peerDependencies: Record<string, string> }>;
    };
    if (file === "manifest.json") value.pm_min_version = "2026.10.4";
    else if (file === "package.json") value.peerDependencies!["@unbrained/pm-cli"] = ">=2026.10.4";
    else value.packages![""].peerDependencies["@unbrained/pm-cli"] = ">=2026.10.4";
    await writeFile(join(scratch, file), JSON.stringify(value));
  }
  const floor = runRevertTests(scratch, variables, ["test/smoke.test.ts"], "declared host minimum");
  assert.equal(floor.status, 1); assert.ok((floor.stdout + floor.stderr).includes("the declared minimum must include guarded schema loading"));
  results.push({ revertedBehavior: "npm, manifest and lock permit the unsupported old host", passed: 0, failed: 1 });
  const fixed = runRevertTests(source, variables, ["test/estimate-units.test.ts", "test/smoke.test.ts"], "forward create lineages|forward retry revalidates|historical and malformed deletion|a peer revision cannot|missing planning revisions|estimate ignore mappings|forward producers and validators|declared host minimum");
  assertFixed(fixed, 8);
  const reviewedCheckoutMutated = checkoutUnchanged();
  const report = { reverted: results, fixed: { passed: 8, failed: 0 }, reviewedCheckoutMutated };
  await writeRevertReport(report);
});
