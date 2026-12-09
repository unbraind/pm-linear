/** Prove incoherent planning observations and revision fallback fail in owned disposable copies. */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  withRevertWorkspace,
  proveSourceReverts,
  writeRevertReport,
  revertEnvironment,
  runRevertTests,
  assertFixed,
} from "./support/revert-proof.ts";

await withRevertWorkspace("linear-snapshot-revert-", ["test/native-reference.ts", "test/estimate-units.test.ts"], async (source, scratch, checkoutUnchanged) => {
  const original = await readFile(join(source, "index.ts"), "utf8");
  const mutants = [
    { name: "revision captured independently of the planning document", pattern: "planning images", failure: "a mixed planning image must be skipped",
      before: "if (schemaDigest(planned) === schemaDigest(observed)) revisions.set(item.id, target.revision);",
      after: "revisions.set(item.id, target.revision);" },
    { name: "missing planning revision silently adopts current target", pattern: "missing planning revisions", failure: "an existing target requires a paired revision",
      before: "const expected = entry.match?.id ? revisions.get(id) : before?.version ? undefined : before?.revision;",
      after: "const expected = revisions.get(entry.match?.id ?? \"\") ?? before?.revision;" },
  ];
  const variables = revertEnvironment(scratch);
  await writeFile(join(scratch, "index.ts"), original);
  const results = await proveSourceReverts(scratch, mutants, ["test/estimate-units.test.ts"]);
  const fixed = runRevertTests(source, variables, ["test/estimate-units.test.ts"], "planning images|missing planning revisions");
  assertFixed(fixed, 2);
  const reviewedCheckoutMutated = checkoutUnchanged();
  const report = { reverted: results, fixed: { passed: 2, failed: 0 }, reviewedCheckoutMutated };
  await writeRevertReport(report);
});
