/** Prove class regressions fail behaviorally in disposable source copies; never mutate the reviewed checkout. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import { revertedReceipt, withRevertWorkspace, writeRevertReport, revertEnvironment, runRevertTests, assertFixed, assertReverted, replaceOccurrence } from "./support/revert-proof.ts";
await withRevertWorkspace("linear-boundary-reverts-", ["test/import-boundaries.test.ts", "test/network.test.ts", "test/prepared-provenance.test.ts"], async (source, scratch, checkoutUnchanged) => {
  const original = await readFile(join(source, "index.ts"), "utf8");
  const mutants: Array<{ name: string; pattern: string; before: string; after: string; extraBefore?: string; extraAfter?: string; file?: string; occurrence?: number }> = [
    { name: "ambiguous native provenance becomes an unmatched create", pattern: "identity class: generated", before: 'const ambiguous = ambiguousLinearIds(await readPmItems(pmRoot));', after: 'const ambiguous = new Set<string>();' },
    { name: "duplicate provider identities create separate native targets", pattern: "identity class: duplicate provider", before: 'if (seen.has(entry.linearId)) ambiguous.add(entry.linearId);', after: 'void entry.linearId;' },
    { name: "declared SDK identity disagrees with written provenance", file: "prepared-provenance.test.ts", pattern: "identity class: prepared", before: ' || parseProvenance(entry.description)?.linear_id !== entry.linearId', after: '' },
    { name: "sync ambiguity prefilter drops the explicit conflict", pattern: "identity class: generated", before: 'filteredResults.push(linearProvenanceConflict(issue.id));', after: 'void issue.id;' },
    { name: "unconfirmed rows no longer affect process status", pattern: "outcome class", before: '(result.unconfirmed ?? 0) > 0', after: 'false', extraBefore: 'row.action === "unconfirmed"', extraAfter: 'false' },
    { name: "observer failures incorrectly report successful process status", pattern: "outcome observer class", before: 'row.code === "import_observer_failed" || ', after: '' },
    { name: "failed native rows no longer affect process status", pattern: "outcome class", before: 'row.code === "import_failed"', after: 'false' },
    { name: "CLI route all routes omits host exit_code", pattern: "identity class: generated", before: '...linearImportStatus(result),\n', after: '' },
    { name: "SDK atomic request silently accepts forward-only writes", pattern: "atomic class", before: 'assertLinearImportMode(options.atomic, options.forwardOnly);', after: '' },
    { name: "atomic-named entrypoint silently accepts forward-only writes", pattern: "atomic class", before: 'assertLinearImportMode(true, opts.forwardOnly);', after: '' },
    { name: "export submits non-unique provider targets", pattern: "identity export class", file: "network.test.ts", before: 'const applicablePayloads = payloads.filter((payload) => !payload.linearId || !ambiguous.has(payload.linearId));', after: 'const applicablePayloads = payloads;' },
    { name: "export failures omit nonzero host status", pattern: "export --push isolates", file: "network.test.ts", before: '...(skipped > 0 ? { exit_code: EXIT_CODE.GENERIC_FAILURE } : {}),', after: '' },
  ];
  const variables = revertEnvironment(scratch, { PATH: [join(source, "node_modules/.bin"), process.env.PATH ?? ""].join(delimiter), TMPDIR: tmpdir() });
  const results = [];
  for (const mutant of mutants) {
    let changed = replaceOccurrence(original, mutant.before, mutant.after, mutant.name, mutant.occurrence);
    if (mutant.extraBefore !== undefined && mutant.extraAfter !== undefined) { assert.ok(changed.includes(mutant.extraBefore)); changed = changed.replace(mutant.extraBefore, mutant.extraAfter); }
    await writeFile(join(scratch, "index.ts"), changed);
    const run = runRevertTests(scratch, variables, [`test/${mutant.file ?? "import-boundaries.test.ts"}`], mutant.pattern);
    assertReverted(run, mutant.name, /AssertionError/);
    results.push(revertedReceipt(mutant.name));
    process.stdout.write(`proved: ${mutant.name}\n`);
  }
  await writeFile(join(scratch, "index.ts"), original);
  const fixed = runRevertTests(scratch, variables, ["test/import-boundaries.test.ts", "test/network.test.ts", "test/prepared-provenance.test.ts"], "class:|export --push isolates|identity export class");
  assertFixed(fixed, 8);
  const reviewedCheckoutMutated = checkoutUnchanged();
  const report = { sourceSha256: createHash("sha256").update(original).digest("hex"), reverted: results, fixed: { passed: 8, failed: 0 }, reviewedCheckoutMutated };
  await writeRevertReport(report);
});
