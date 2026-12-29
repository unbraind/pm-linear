/** Prove the point-preservation regression fails when only import provenance production is reverted. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { withRevertWorkspace, writeRevertReport, revertEnvironment, replaceOccurrence } from "./support/revert-proof.ts";
import { isMainInvocation } from "../scripts/script-launcher.ts";

const proof = {
  source: "index.ts", name: "estimate unit provenance", testFiles: ["test/estimate-units.test.ts"],
  pattern: "five points stay points", before: "tags.push(encodeLinearEstimate(issue.team, issue.estimate ?? null, estimateMapping ?? prior));", after: "void prior;",
};
/** Point-preservation mutation and its test selector. */
export const proofs = [proof];

if (isMainInvocation(process.argv, import.meta.url)) await withRevertWorkspace("linear-units-revert-", ["test/native-reference.ts", "test/estimate-units.test.ts"], async (source, scratch, checkoutUnchanged) => {
  const original = await readFile(join(source, "index.ts"), "utf8");
  await writeFile(join(scratch, "index.ts"), replaceOccurrence(original, proof.before, proof.after, proof.name));
  const variables = revertEnvironment(scratch);
  const args = ["--test", "--test-reporter=spec", "--test-concurrency=1", `--test-name-pattern=${proof.pattern}`, ...proof.testFiles];
  const reverted = spawnSync(process.execPath, args, { cwd: scratch, encoding: "utf8", env: variables, timeout: 60000 });
  assert.equal(reverted.status, 1, "Behavioral revert must fail the acceptance test");
  assert.match(reverted.stdout + reverted.stderr, /five points stay points/);
  // The reverted plan encodes no estimate contract, so the selected test reads points from a missing row.
  assert.match(reverted.stdout + reverted.stderr, /Cannot read properties of undefined \(reading ['"]points['"]\)/);
  const fixed = spawnSync(process.execPath, args, { cwd: source, encoding: "utf8", env: variables, timeout: 60000 });
  assert.equal(fixed.status, 0, "The unchanged implementation must pass after the disposable revert");
  assert.match(fixed.stdout, /^ℹ tests 1$/m, "Exactly the selected test runs in the fixed checkout");
  const reviewedCheckoutMutated = checkoutUnchanged();
  const result = { changedFunction: "buildItemPlan", reverted: { passed: 0, failed: 1 }, fixed: { passed: 1, failed: 0 }, reviewedCheckoutMutated };
  await writeRevertReport(result);
});
