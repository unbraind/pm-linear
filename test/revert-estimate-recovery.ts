/** Prove forward retry, foreign identity, revision and host-contract regressions in disposable copies. */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { withRevertWorkspace, proveSourceReverts, replaceOccurrence, reportRestored, revertEnvironment, runRevertTests } from "./support/revert-proof.ts";
import { isMainInvocation } from "../scripts/script-launcher.ts";

const testFiles = ["test/estimate-units.test.ts"];
/** Files and selector for the restored checkout. */
export const restored = { files: ["test/estimate-units.test.ts", "test/smoke.test.ts"], pattern: "forward create lineages|forward retry revalidates|historical and malformed deletion|a peer revision cannot|missing planning revisions|estimate ignore mappings|forward producers and validators|declared host minimum" };
const floorFiles = ["test/smoke.test.ts"];
const floorPattern = "declared host minimum|manifest host floor matches";
const floorChanges = [
  ["manifest.json", "pm_min_version", ""], ["package.json", "@unbrained/pm-cli", ">="], ["package-lock.json", "@unbrained/pm-cli", ">="],
].map(([source, field, minimum]) => ({
  source, name: `${source} host floor`, testFiles: floorFiles, pattern: floorPattern,
  before: `"${field}": "${minimum}2026.11.23"`, after: `"${field}": "${minimum}2026.10.4"`,
}));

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

/** Mutations and their test selectors, shared with the proof catalog. */
const estimateProofs = mutants.map((m) => ({ ...m, source: "index.ts", testFiles }));
export const proofs = [...estimateProofs, ...floorChanges];

if (isMainInvocation(process.argv, import.meta.url)) await withRevertWorkspace("linear-recovery-revert-", ["test/native-reference.ts", "test/estimate-units.test.ts", "test/smoke.test.ts", "manifest.json", "package.json", "package-lock.json"], async (source, scratch, checkoutUnchanged) => {
  const variables = revertEnvironment(scratch);
  const results = await proveSourceReverts(scratch, estimateProofs.map((m) => ({ ...m, failure: new RegExp(m.failure, "i") })), testFiles);
  for (const { source: file, name, before, after } of floorChanges) {
    const path = join(scratch, file);
    const current = await readFile(path, "utf8");
    await writeFile(path, replaceOccurrence(current, before, after, name));
  }
  const floor = runRevertTests(scratch, variables, floorFiles, floorPattern);
  assert.equal(floor.status, 1); assert.ok((floor.stdout + floor.stderr).includes("the declared minimum must include guarded schema loading"));
  results.push({ revertedBehavior: "npm, manifest and lock permit the unsupported old host", passed: 0, failed: 1 });
  await reportRestored(source, variables, restored, 8, results, checkoutUnchanged);
});
