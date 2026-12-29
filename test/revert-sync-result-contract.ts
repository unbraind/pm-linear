/** Revert SDK payload, CLI compactness and assignment-guidance regressions only in owned copies. */
import {
  proveFileReverts,
  withRevertWorkspace,
  writeRevertReport,
  revertEnvironment,
  runRevertTests,
  assertFixed,
} from "./support/revert-proof.ts";
import { isMainInvocation } from "../scripts/script-launcher.ts";

const boundary = 'const result = { ...applied, issues, importResults:';
const testFiles = ["test/sync-result-contract.test.ts"];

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

/** Mutations and their test selectors, shared with the proof catalog. */
export const proofs = mutants.map((m) => ({ ...m, source: ("file" in m ? m.file : undefined) ?? "index.ts", testFiles }));

if (isMainInvocation(process.argv, import.meta.url)) await withRevertWorkspace("linear-result-revert-", ["test/sync-result-contract.test.ts", "README.md"], async (_source, scratch, checkoutUnchanged) => {
  const variables = revertEnvironment(scratch);
  const results = await proveFileReverts(scratch, variables, proofs);
  const fixed = runRevertTests(scratch, variables, testFiles);
  assertFixed(fixed, 2);
  const reviewedCheckoutMutated = checkoutUnchanged();
  const report = { reverted: results, fixed: { passed: 2, failed: 0 }, reviewedCheckoutMutated };
  await writeRevertReport(report);
});
