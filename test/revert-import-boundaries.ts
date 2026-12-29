/** Prove class regressions fail behaviorally in disposable source copies; never mutate the reviewed checkout. */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import { revertedReceipt, withRevertWorkspace, writeRevertReport, revertEnvironment, runRevertTests, assertFixed, assertReverted, replaceOccurrence } from "./support/revert-proof.ts";
import { isMainInvocation } from "../scripts/script-launcher.ts";

/** Files and selector for the restored checkout. */
export const restored = { files: ["test/import-boundaries.test.ts", "test/network.test.ts", "test/prepared-provenance.test.ts"], pattern: "class:|export --push isolates|identity export class" };

const mutants: Array<{ name: string; pattern: string; before: string; after: string; file?: string }> = [
  { name: "ambiguous native provenance becomes an unmatched create", pattern: "identity class: generated", before: 'const ambiguous = ambiguousLinearIds(await readPmItems(pmRoot));', after: 'const ambiguous = new Set<string>();' },
  { name: "duplicate provider identities create separate native targets", pattern: "identity class: duplicate provider", before: 'if (seen.has(entry.linearId)) ambiguous.add(entry.linearId);', after: 'void entry.linearId;' },
  { name: "declared SDK identity disagrees with written provenance", file: "prepared-provenance.test.ts", pattern: "identity class: prepared", before: ' || parseProvenance(entry.description)?.linear_id !== entry.linearId', after: '' },
  { name: "sync ambiguity prefilter drops the explicit conflict", pattern: "identity class: generated", before: 'filteredResults.push(linearProvenanceConflict(issue.id));', after: 'void issue.id;' },
  { name: "unconfirmed rows no longer affect process status", pattern: "changed although the call failed",
    before: 'const failed = (result.unconfirmed ?? 0) > 0 || result.importResults?.some((row) =>\n    row.action === "unconfirmed" || ',
    after: 'const failed = result.importResults?.some((row) =>\n    ' },
  { name: "observer failures incorrectly report successful process status", pattern: "outcome observer class", before: 'row.code === "import_observer_failed" || ', after: '' },
  { name: "failed native rows no longer affect process status", pattern: "outcome class", before: 'row.code === "import_failed"', after: 'false' },
  { name: "CLI route all routes omits host exit_code", pattern: "identity class: generated", before: '...linearImportStatus(result),\n', after: '' },
  { name: "SDK atomic request silently accepts forward-only writes", pattern: "atomic class", before: 'assertLinearImportMode(options.atomic, options.forwardOnly);', after: '' },
  { name: "atomic-named entrypoint silently accepts forward-only writes", pattern: "atomic class", before: 'assertLinearImportMode(true, opts.forwardOnly);', after: '' },
  { name: "export submits non-unique provider targets", pattern: "identity export class", file: "network.test.ts", before: 'const applicablePayloads = payloads.filter((payload) => !conflicts(payload));', after: 'const applicablePayloads = payloads;' },
  { name: "export failures omit nonzero host status", pattern: "export --push isolates", file: "network.test.ts", before: '...(skipped > 0 ? { exit_code: EXIT_CODE.GENERIC_FAILURE } : {}),', after: '' },
];

/** Mutations and their test selectors, shared with the proof catalog. */
export const proofs = mutants.map((m) => ({ ...m, source: "index.ts", testFiles: [`test/${m.file ?? "import-boundaries.test.ts"}`] }));

if (isMainInvocation(process.argv, import.meta.url)) await withRevertWorkspace("linear-boundary-reverts-", ["test/import-boundaries.test.ts", "test/network.test.ts", "test/prepared-provenance.test.ts"], async (source, scratch, checkoutUnchanged) => {
  const original = await readFile(join(source, "index.ts"), "utf8");
  const variables = revertEnvironment(scratch, { PATH: [join(source, "node_modules/.bin"), process.env.PATH ?? ""].join(delimiter), TMPDIR: tmpdir() });
  const results = [];
  for (const mutant of proofs) {
    const changed = replaceOccurrence(original, mutant.before, mutant.after, mutant.name);
    await writeFile(join(scratch, "index.ts"), changed);
    const run = runRevertTests(scratch, variables, mutant.testFiles, mutant.pattern);
    assertReverted(run, mutant.name, /AssertionError/);
    results.push(revertedReceipt(mutant.name));
    process.stdout.write(`proved: ${mutant.name}\n`);
  }
  await writeFile(join(scratch, "index.ts"), original);
  const fixed = runRevertTests(scratch, variables, restored.files, restored.pattern);
  assertFixed(fixed, 9);
  const reviewedCheckoutMutated = checkoutUnchanged();
  const report = { sourceSha256: createHash("sha256").update(original).digest("hex"), reverted: results, fixed: { passed: 9, failed: 0 }, reviewedCheckoutMutated };
  await writeRevertReport(report);
});
