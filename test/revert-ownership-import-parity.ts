/** Prove acquisition and writer-selection regressions fail in disposable copies. */
import {
  withRevertWorkspace,
  proveSourceReverts,
  reportRestored,
  revertEnvironment,
} from "./support/revert-proof.ts";
import { isMainInvocation } from "../scripts/script-launcher.ts";

const testFiles = ["test/ownership.test.ts"];
const defaultPattern = "ownership shares every import writer";
/** Files and selector for the restored checkout. */
export const restored = { files: testFiles, pattern: "ownership shares every import writer|ownership retains isolated" };

const mutants = [
  { name: "ownership acquisition omits team metadata", before: "issue(id: $id) { ${LINEAR_IMPORT_FIELDS} }",
    after: "issue(id: $id) { id identifier title description priority estimate updatedAt state { name type } labels(first: 128) { nodes { name } pageInfo { hasNextPage } } dueDate cycle { name } assignee { name email } project { name } customer { name } url }" },
  { name: "previewLinearOwnership selects the legacy writer for a scale-aware issue",
    before: "fetchIssues: async () => [issue]",
    after: "fetchIssues: async () => [{ ...issue, team: undefined }]" },
];

/** Mutations and their test selectors, shared with the proof catalog. */
export const proofs = mutants.map((m) => ({ ...m, source: "index.ts", testFiles, pattern: defaultPattern }));

if (isMainInvocation(process.argv, import.meta.url)) await withRevertWorkspace("linear-ownership-parity-revert-", ["test/ownership.test.ts", "test/native-reference.ts"], async (source, scratch, checkoutUnchanged) => {
  const variables = revertEnvironment(scratch);
  const results = await proveSourceReverts(scratch, proofs, testFiles, "projection must equal SDK-read imported state", defaultPattern);
  await reportRestored(source, variables, restored, 2, results, checkoutUnchanged);
});
