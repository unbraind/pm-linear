/** Prove the point-preservation regression fails when only import provenance production is reverted. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { withRevertWorkspace, writeRevertReport, revertEnvironment } from "./support/revert-proof.ts";

await withRevertWorkspace("linear-units-revert-", ["test/native-reference.ts", "test/estimate-units.test.ts"], async (source, scratch, checkoutUnchanged) => {
  const original = await readFile(join(source, "index.ts"), "utf8");
  const behavior = "tags.push(encodeLinearEstimate(issue.team, issue.estimate ?? null, estimateMapping ?? prior));";
  assert.ok(original.includes(behavior));
  await writeFile(join(scratch, "index.ts"), original.replace(behavior, "void prior; // Revert only buildItemPlan's unit provenance production."));
  const variables = revertEnvironment(scratch);
  const args = ["--test", "--test-reporter=spec", "--test-concurrency=1", "--test-name-pattern=five points stay points", "test/estimate-units.test.ts"];
  const reverted = spawnSync(process.execPath, args, { cwd: scratch, encoding: "utf8", env: variables });
  assert.equal(reverted.status, 1, "Behavioral revert must fail the acceptance test");
  assert.match(reverted.stdout + reverted.stderr, /five points stay points/);
  // The reverted plan encodes no estimate contract, so the selected test reads points from a missing row.
  assert.match(reverted.stdout + reverted.stderr, /Cannot read properties of undefined \(reading ['"]points['"]\)/);
  const fixed = spawnSync(process.execPath, args, { cwd: source, encoding: "utf8", env: variables });
  assert.equal(fixed.status, 0, "The unchanged implementation must pass after the disposable revert");
  assert.match(fixed.stdout, /^ℹ tests 1$/m, "Exactly the selected test runs in the fixed checkout");
  const reviewedCheckoutMutated = checkoutUnchanged();
  const result = { changedFunction: "buildItemPlan", reverted: { passed: 0, failed: 1 }, fixed: { passed: 1, failed: 0 }, reviewedCheckoutMutated };
  await writeRevertReport(result);
});
