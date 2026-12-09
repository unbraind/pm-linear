/** Revert SDK payload, CLI compactness and assignment-guidance regressions only in owned copies. */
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
await withRevertWorkspace("linear-result-revert-", ["test/sync-result-contract.test.ts", "README.md"], async (source, scratch, checkoutUnchanged) => {
  const original = await readFile(join(source, "index.ts"), "utf8"), readme = await readFile(join(source, "README.md"), "utf8");
  const boundary = 'const result = { ...applied, issues, importResults:';
  const mutants = [
    { name: "sync discards all fetched issues", before: boundary, after: 'const result = { ...applied, issues: [], importResults:', pattern: "sync fetched" },
    { name: "atomic flag discards fetched issues", before: boundary, after: 'const result = { ...applied, issues: options.atomic ? [] : issues, importResults:', pattern: "sync fetched" },
    { name: "dry-run discards fetched issues", before: boundary, after: 'const result = { ...applied, issues: options.dryRun ? [] : issues, importResults:', pattern: "sync fetched" },
    { name: "local filters redefine fetched membership", before: boundary, after: 'const result = { ...applied, issues: issues.filter((issue) => prepared.some((entry) => entry.linearId === issue.id)), importResults:', pattern: "sync fetched" },
    { name: "failed targets disappear from fetched data", before: boundary, after: 'const result = { ...applied, issues: applied.importResults?.some((row) => row.code === "import_failed") ? [] : issues, importResults:', pattern: "sync fetched" },
    { name: "native normalization leaks into fetched payloads", before: boundary, after: 'const result = { ...applied, issues: issues.map((issue) => ({ ...issue, title: issue.title.trim() })), importResults:', pattern: "sync fetched" },
    { name: "execution sorting replaces provider ordering", before: boundary, after: 'const result = { ...applied, issues: [...issues].sort((a, b) => a.id.localeCompare(b.id)), importResults:', pattern: "sync fetched" },
    { name: "CLI route all routes leaks fetched payloads", before: 'dryRun: Boolean(result.dryRun)', after: 'issues: result.issues, dryRun: Boolean(result.dryRun)', pattern: "assignment clearing" },
    { name: "legacy omitted assignees incorrectly retain local values", before: 'if (observed) unset.push(key);', after: 'if (observed && (key !== "assignee" || readLinearEstimate(entry.tags).contract)) unset.push(key);', pattern: "assignment clearing" },
    { name: "README promises legacy assignment preservation", file: "README.md", before: 'Every payload family clears absent mapped', after: 'Omitted optional assignments retain the current local value for legacy payloads; scale-aware imports clear absent mapped', pattern: "assignment clearing" },
  ];
  const variables = revertEnvironment(scratch);
  const results = [];
  for (const mutant of mutants) {
    await writeFile(join(scratch, "index.ts"), original); await writeFile(join(scratch, "README.md"), readme);
    const name = ("file" in mutant ? mutant.file : undefined) ?? "index.ts", text = name === "README.md" ? readme : original;
    await writeFile(join(scratch, name), replaceOccurrence(text, mutant.before, mutant.after, mutant.name));
    results.push(proveBehavioralFailure(scratch, variables, ["test/sync-result-contract.test.ts"], mutant));
  }
  await writeFile(join(scratch, "index.ts"), original); await writeFile(join(scratch, "README.md"), readme);
  const fixed = runRevertTests(scratch, variables, ["test/sync-result-contract.test.ts"]);
  assertFixed(fixed, 2);
  const reviewedCheckoutMutated = checkoutUnchanged();
  const report = { reverted: results, fixed: { passed: 2, failed: 0 }, reviewedCheckoutMutated };
  await writeRevertReport(report);
});
