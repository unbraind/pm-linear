/** Prove import mirror policy and observational guard regressions fail only in disposable source copies. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir, devNull } from "node:os";
import { join } from "node:path";
import { withRevertWorkspace, writeRevertReport, revertEnvironment, replaceOccurrence, runRevertTests, assertFixed } from "./support/revert-proof.ts";
import { isMainInvocation } from "../scripts/script-launcher.ts";

const testFiles = ["test/import-isolation-budget.test.ts"];

const mutants = [
  { name: "import mirror reuses the observational entry limit", before: 'return readClosureItems(source, selections, projection, 65536);', after: 'return readClosureItems(source, selections, projection, 20000);' },
  { name: "observational default is accidentally widened", before: 'entryLimit = 20000', after: 'entryLimit = 65536' },
  { name: "dry-run bypasses the shared import mirror policy", before: 'const staged = await readImportMirror(root, [],', after: 'const staged = await readClosureItems(root, [],' },
  { name: "native close validation bypasses the shared import mirror policy", before: 'await readImportMirror(pmRoot, [id], async (copy) => {', after: 'await readClosureItems(pmRoot, [id], async (copy) => {' },
];

/** Mutations and their test selectors, shared with the proof catalog. */
export const proofs = mutants.map((m) => ({ ...m, source: "index.ts", testFiles }));

if (isMainInvocation(process.argv, import.meta.url)) await withRevertWorkspace("linear-mirror-reverts-", testFiles, async (root, scratch, checkoutUnchanged) => {
  const original = await readFile(join(root, "index.ts"), "utf8");
  const variables = revertEnvironment(scratch, { GIT_CEILING_DIRECTORIES: undefined, TMPDIR: tmpdir(), GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: "1" });
  const results = [];
  for (const mutant of proofs) {
    await writeFile(join(scratch, "index.ts"), replaceOccurrence(original, mutant.before, mutant.after, mutant.name));
    const result = runRevertTests(scratch, variables, testFiles, undefined, 1500000);
    assert.equal(result.status, 1, `${mutant.name}: ${(result.stdout + result.stderr).slice(-1800)}`);
    assert.match(result.stdout + result.stderr, /Tracker isolation budget exceeded|AssertionError/);
    results.push({ behavior: mutant.name, passed: 0, failed: 1 });
    process.stdout.write(`proved: ${mutant.name}\n`);
  }
  await writeFile(join(scratch, "index.ts"), original);
  const fixed = runRevertTests(scratch, variables, testFiles, undefined, 1500000);
  assertFixed(fixed, 1);
  const reviewedCheckoutMutated = checkoutUnchanged();
  const report = { sourceSha256: createHash("sha256").update(original).digest("hex"), mutants: results, fixed: { passed: 1, failed: 0 }, reviewedCheckoutMutated };
  await writeRevertReport(report);
}, true);
