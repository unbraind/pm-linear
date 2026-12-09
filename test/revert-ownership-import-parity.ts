/** Prove acquisition and writer-selection regressions fail in disposable copies. */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  withRevertWorkspace,
  proveSourceReverts,
  writeRevertReport,
  revertEnvironment,
  assertFixed,
  runRevertTests,
} from "./support/revert-proof.ts";

await withRevertWorkspace("linear-ownership-parity-revert-", ["test/ownership.test.ts", "test/native-reference.ts"], async (source, scratch, checkoutUnchanged) => {
  const original = await readFile(join(source, "index.ts"), "utf8");
  const mutants = [
    { name: "ownership acquisition omits team metadata", before: "issue(id: $id) { ${LINEAR_IMPORT_FIELDS} }",
      after: "issue(id: $id) { id identifier title description priority estimate updatedAt state { name type } labels(first: 128) { nodes { name } pageInfo { hasNextPage } } dueDate cycle { name } assignee { name email } project { name } customer { name } url }" },
    { name: "previewLinearOwnership selects the legacy writer for a scale-aware issue",
      before: "fetchIssues: async () => [issue]",
      after: "fetchIssues: async () => [{ ...issue, team: undefined }]" },
    { name: "legacy projection loses isolated repeat-closure compatibility",
      before: "projectionForce: !issue.team",
      after: "projectionForce: false", pattern: "ownership retains isolated", failure: "projection_failed" },
  ];
  const variables = revertEnvironment(scratch);
  await writeFile(join(scratch, "index.ts"), original);
  const results = await proveSourceReverts(scratch, mutants, ["test/ownership.test.ts"], "projection must equal SDK-read imported state", "ownership shares every import writer");
  const fixed = runRevertTests(source, variables, ["test/ownership.test.ts"], "ownership shares every import writer|ownership retains isolated");
  assertFixed(fixed, 2);
  const reviewedCheckoutMutated = checkoutUnchanged();
  const report = { reverted: results, fixed: { passed: 2, failed: 0 }, reviewedCheckoutMutated };
  await writeRevertReport(report);
});
