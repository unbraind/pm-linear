/** Behavioral class reverts execute only in disposable non-git source copies. */
import { spawnSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { replaceOccurrence, runRevertTests, assertReverted, revertedReceipt, withRevertWorkspace, writeRevertReport, revertEnvironment, assertFixed } from "./support/revert-proof.ts";
await withRevertWorkspace("linear-forward-revert-", ["test/forward-import.test.ts", "test/native-reference.ts", "test/estimate-units.test.ts"], async (source, scratch, checkoutUnchanged) => {
  const original = await readFile(join(source, "index.ts"), "utf8");
  const mutants = [
    { name: "unchanged status is resubmitted, including repeated close", file: "forward-import.test.ts", pattern: "forward-only title", failure: "2",
      before: 'if (unset.length) values.unset = unset;', after: 'if (unset.length) values.unset = unset; if (observed) values.status = status;' },
    { name: "later item failure rolls back earlier completed writes", file: "forward-import.test.ts", pattern: "forward-only title", failure: "closed",
      before: '// Never rewrite an earlier success or a peer\'s state to compensate for a later error.',
      after: 'for (const target of targets) if (results.some((row) => row.id === target.id && row.action === "updated") && target.before?.version) await pm.restore(target.id, String(target.before.version));' },
    { name: "dependent plan ignores a skipped prerequisite", file: "forward-import.test.ts", pattern: "skipped prerequisite", failure: "1",
      before: 'prerequisites.get(dependent)?.add(required);', after: 'void required;' },
    { name: "dependent mutation omits its immediate revision reread", file: "estimate-units.test.ts", pattern: "forward retry revalidates", failure: "1",
      before: 'current = await observeEstimateTarget(pmRoot, id);\n      if (current.revision !== expected) {',
      after: 'current = await observeEstimateTarget(pmRoot, id);\n      if (false) {' },
    { name: "native preview includes installed runtime code pointers as tracker data", file: "forward-import.test.ts", pattern: "forward-only title", failure: "1",
      before: `await readImportMirror(pmRoot, [id], async (copy) => {
          await assertSdkFunction(sdk.previewItemMutations, "previewItemMutations")({ pmRoot: copy,
            transactionId: \`linear-preview-\${schemaDigest([id, expected, values])}\`, author,
            mutations: [{ op: "update", id, options: values }] });
          return { synced: 0, created: 0, updated: 0, skipped: 0, team: options.team };
        });`,
      after: `await assertSdkFunction(sdk.previewItemMutations, "previewItemMutations")({ pmRoot,
          transactionId: \`linear-preview-\${schemaDigest([id, expected, values])}\`, author,
          mutations: [{ op: "update", id, options: values }] });` },
  ];
  const vars = revertEnvironment(scratch);
  const results = [];
  for (const mutant of mutants) {
    await writeFile(join(scratch, "index.ts"), replaceOccurrence(original, mutant.before, mutant.after, mutant.name));
    const result = runRevertTests(scratch, vars, [`test/${mutant.file}`], mutant.pattern);
    assertReverted(result, mutant.name, /AssertionError/);
    results.push(revertedReceipt(mutant.name));
  }
  await writeFile(join(scratch, "index.ts"), original);
  const fixed = spawnSync(process.execPath, ["--test", "--test-concurrency=1", "--test-name-pattern=forward-only title|skipped prerequisite|forward retry revalidates", "test/forward-import.test.ts", "test/estimate-units.test.ts"], { cwd: scratch, env: vars, encoding: "utf8", timeout: 600000 });
  assertFixed(fixed, 3);
  const reviewedCheckoutMutated = checkoutUnchanged();
  const report = { reverted: results, fixed: { passed: 3, failed: 0 }, reviewedCheckoutMutated };
  await writeRevertReport(report);
});
