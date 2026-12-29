/** Behavioral class reverts execute only in disposable non-git source copies. */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { replaceOccurrence, runRevertTests, proveBehavioralFailure, withRevertWorkspace, writeRevertReport, revertEnvironment, assertFixed } from "./support/revert-proof.ts";
await withRevertWorkspace("linear-forward-revert-", ["test/forward-import.test.ts", "test/native-reference.ts", "test/estimate-units.test.ts"], async (source, scratch, checkoutUnchanged) => {
  const original = await readFile(join(source, "index.ts"), "utf8");
  const mutants = [
    // A status that is sent again needs no proof here: pm itself writes no second close for it (measured from 2026.11.17 on).
    { name: "later item failure rolls back earlier completed writes", file: "forward-import.test.ts", pattern: "forward-only title",
      before: '// Never rewrite an earlier success or a peer\'s state to compensate for a later error.',
      after: 'for (const target of targets) if (results.some((row) => row.id === target.id && row.action === "updated") && target.before?.version) await pm.restore(target.id, String(target.before.version));' },
    { name: "dependent plan ignores a skipped prerequisite", file: "forward-import.test.ts", pattern: "skipped prerequisite",
      before: 'prerequisites.get(dependent)?.add(required);', after: 'void required;' },
    { name: "dependent mutation omits its immediate revision reread", file: "estimate-units.test.ts", pattern: "forward retry revalidates",
      before: 'current = await observeEstimateTarget(pmRoot, id);\n      if (current.revision !== expected) {',
      after: 'current = await observeEstimateTarget(pmRoot, id);\n      if (false) {' },
  ];
  const vars = revertEnvironment(scratch);
  const results = [];
  for (const mutant of mutants) {
    await writeFile(join(scratch, "index.ts"), replaceOccurrence(original, mutant.before, mutant.after, mutant.name));
    results.push(proveBehavioralFailure(scratch, vars, [`test/${mutant.file}`], mutant));
  }
  await writeFile(join(scratch, "index.ts"), original);
  const fixed = runRevertTests(scratch, vars, ["test/forward-import.test.ts", "test/estimate-units.test.ts"],
    "forward-only title|skipped prerequisite|forward retry revalidates");
  assertFixed(fixed, 3);
  const reviewedCheckoutMutated = checkoutUnchanged();
  const report = { reverted: results, fixed: { passed: 3, failed: 0 }, reviewedCheckoutMutated };
  await writeRevertReport(report);
});
