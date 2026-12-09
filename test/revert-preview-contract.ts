/** Behavioral projection, simulation and lifecycle-oracle reverts in disposable non-git copies. */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  proveBehavioralFailure,
  withRevertWorkspace,
  writeRevertReport,
  revertEnvironment,
  runRevertTests,
  assertFixed,
  replaceOccurrence,
} from "./support/revert-proof.ts";
await withRevertWorkspace("linear-preview-contract-", ["test/ownership.test.ts", "test/estimate-units.test.ts", "test/native-reference.ts"], async (source, scratch, checkoutUnchanged) => {
  const original = await readFile(join(source, "index.ts"), "utf8");
  const reference = await readFile(join(source, "test/native-reference.ts"), "utf8");
  const mutants = [
    { name: "ownership certifies skipped coordinator state", file: "index.ts", before: "if (result.importMode) {", after: "if (false) {", pattern: "projection refuses" },
    { name: "owned projection retains read-only history files", file: "index.ts", before: 'else if (entry.isFile() && ((await lstat(join(entry.parentPath, entry.name))).mode & 0o200) === 0) await chmod(join(entry.parentPath, entry.name), 0o600);', after: '', pattern: "read-only tracker projections" },
    { name: "import route all routes drops simulation mode", file: "index.ts", before: "dryRun: Boolean(result.dryRun)", after: "dryRun: false", pattern: "every simulated" },
    { name: "empty provider pages drop simulation mode", file: "index.ts", before: 'unconfirmed: 0, ...(options.dryRun ? { dryRun: true, prepared: [] } : {})', after: 'unconfirmed: 0', pattern: "every simulated" },
    { name: "reference compares raw hyphenated status names", file: "test/native-reference.ts", before: "const status = normalizeStatusInput(desired, registry);", after: "const status = desired;", pattern: "model oracle" },
    { name: "reference repeats unchanged native transitions", file: "test/native-reference.ts", before: "previous !== status", after: "true", pattern: "model oracle" },
    { name: "reference omits registry terminal close reason", file: "test/native-reference.ts", before: "isTerminalStatus(status, registry)", after: "false", pattern: "model oracle" },
  ];
  const variables = revertEnvironment(scratch);
  const results = [];
  for (const mutant of mutants) {
    await writeFile(join(scratch, "index.ts"), original);
    await writeFile(join(scratch, "test/native-reference.ts"), reference);
    const before = mutant.file === "index.ts" ? original : reference;
    await writeFile(join(scratch, mutant.file), replaceOccurrence(before, mutant.before, mutant.after, mutant.name));
    results.push(proveBehavioralFailure(scratch, variables, ["test/ownership.test.ts", "test/estimate-units.test.ts"], mutant));
  }
  await writeFile(join(scratch, "index.ts"), original);
  await writeFile(join(scratch, "test/native-reference.ts"), reference);
  const fixed = runRevertTests(scratch, variables, ["test/ownership.test.ts", "test/estimate-units.test.ts"], "projection refuses|every simulated|model oracle|read-only tracker projections");
  assertFixed(fixed, 4);
  const reviewedCheckoutMutated = checkoutUnchanged();
  const report = { reverted: results, fixed: { passed: 4, failed: 0 }, reviewedCheckoutMutated };
  await writeRevertReport(report);
});
