/** Behavioral projection, simulation and lifecycle-oracle reverts in disposable non-git copies. */
import {
  proveFileReverts,
  withRevertWorkspace,
  writeRevertReport,
  revertEnvironment,
  runRevertTests,
  assertFixed,
} from "./support/revert-proof.ts";
import { isMainInvocation } from "../scripts/script-launcher.ts";

const testFiles = ["test/ownership.test.ts", "test/estimate-units.test.ts"];
/** Files and selector for the restored checkout. */
export const restored = { files: testFiles, pattern: "projection refuses|every simulated|model oracle|read-only tracker projections" };

const mutants = [
  { name: "ownership certifies skipped coordinator state", file: "index.ts", before: `if (result.skipped || result.unconfirmed || outcomes.length !== selectedIds.length || selectedIds.some((id) =>
          !outcomes.some((row) => row.id === id && !row.code && ["created", "updated", "unchanged"].includes(row.action)))) {`, after: "if (false) {", pattern: "projection refuses" },
  { name: "owned projection retains read-only history files", file: "index.ts", before: 'else if (entry.isFile() && ((await lstat(join(entry.parentPath, entry.name))).mode & 0o200) === 0) await chmod(join(entry.parentPath, entry.name), 0o600);', after: '', pattern: "read-only tracker projections" },
  { name: "import route all routes drops simulation mode", file: "index.ts", before: "dryRun: Boolean(result.dryRun)", after: "dryRun: false", pattern: "every simulated" },
  { name: "empty provider pages drop simulation mode", file: "index.ts", before: 'unconfirmed: 0, ...(options.dryRun ? { dryRun: true, prepared: [] } : {})', after: 'unconfirmed: 0', pattern: "every simulated" },
  { name: "reference compares raw hyphenated status names", file: "test/native-reference.ts", before: "const status = normalizeStatusInput(desired, registry);", after: "const status = desired;", pattern: "model oracle" },
  { name: "reference repeats unchanged native transitions", file: "test/native-reference.ts", before: "previous !== status", after: "true", pattern: "model oracle" },
  { name: "reference omits registry terminal close reason", file: "test/native-reference.ts", before: "isTerminalStatus(status, registry)", after: "false", pattern: "model oracle" },
];

/** Mutations and their test selectors, shared with the proof catalog. */
export const proofs = mutants.map((m) => ({ ...m, source: m.file, testFiles }));

if (isMainInvocation(process.argv, import.meta.url)) await withRevertWorkspace("linear-preview-contract-", ["test/ownership.test.ts", "test/estimate-units.test.ts", "test/native-reference.ts"], async (_source, scratch, checkoutUnchanged) => {
  const variables = revertEnvironment(scratch);
  const results = await proveFileReverts(scratch, variables, proofs);
  const fixed = runRevertTests(scratch, variables, restored.files, restored.pattern);
  assertFixed(fixed, 4);
  const reviewedCheckoutMutated = checkoutUnchanged();
  const report = { reverted: results, fixed: { passed: 4, failed: 0 }, reviewedCheckoutMutated };
  await writeRevertReport(report);
});
