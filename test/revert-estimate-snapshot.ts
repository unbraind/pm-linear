/** Prove incoherent planning observations and revision fallback fail in owned disposable copies. */
import {
  withRevertWorkspace,
  proveSourceReverts,
  reportRestored,
  revertEnvironment,
} from "./support/revert-proof.ts";
import { isMainInvocation } from "../scripts/script-launcher.ts";

const testFiles = ["test/estimate-units.test.ts"];
/** Files and selector for the restored checkout. */
export const restored = { files: testFiles, pattern: "planning images|missing planning revisions" };

const mutants = [
  { name: "revision captured independently of the planning document", pattern: "planning images", failure: "a mixed planning image must be skipped",
    before: "if (schemaDigest(planned) === schemaDigest(observed)) revisions.set(item.id, target.revision);",
    after: "revisions.set(item.id, target.revision);" },
  { name: "missing planning revision silently adopts current target", pattern: "missing planning revisions", failure: "an existing target requires a paired revision",
    before: "const expected = entry.match?.id ? revisions.get(id) : before?.version ? undefined : before?.revision;",
    after: "const expected = revisions.get(entry.match?.id ?? \"\") ?? before?.revision;" },
];

/** Mutations and their test selectors, shared with the proof catalog. */
export const proofs = mutants.map((m) => ({ ...m, source: "index.ts", testFiles }));

if (isMainInvocation(process.argv, import.meta.url)) await withRevertWorkspace("linear-snapshot-revert-", ["test/native-reference.ts", "test/estimate-units.test.ts"], async (source, scratch, checkoutUnchanged) => {
  const variables = revertEnvironment(scratch);
  const results = await proveSourceReverts(scratch, proofs, testFiles);
  await reportRestored(source, variables, restored, 2, results, checkoutUnchanged);
});
