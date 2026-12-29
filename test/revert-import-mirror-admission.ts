/** Prove each import resource limit independently refuses before live writes, using owned source copies. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { devNull, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { replaceOccurrence, revertEnvironment, withRevertWorkspace } from "./support/revert-proof.ts";
import { isMainInvocation } from "../scripts/script-launcher.ts";

const testFiles = ["test/import-mirror-admission.ts"];

const mutants = [
  { name: "import preview silently removes its entry admission limit", before: 'return readClosureItems(source, selections, projection, 65536);', after: 'return readClosureItems(source, selections, projection, Infinity);' },
  { name: "shared mirror silently removes its byte admission limit", before: 'files > entryLimit || bytes > 67108864', after: 'files > entryLimit' },
];

/** Mutations and their test selectors, shared with the proof catalog. */
export const proofs = mutants.map((m) => ({ ...m, source: "index.ts", testFiles }));

if (isMainInvocation(process.argv, import.meta.url)) await withRevertWorkspace("linear-admission-reverts-", ["test/import-mirror-admission.ts", "test/checkout-state.ts"], async (root, scratch, checkoutUnchanged) => {
  const source = await readFile(join(root, "index.ts"), "utf8");
  const variables = revertEnvironment(scratch, { TMPDIR: tmpdir(), GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: "1" });
  const results = [];
  for (const mutant of proofs) {
    await writeFile(join(scratch, "index.ts"), replaceOccurrence(source, mutant.before, mutant.after, mutant.name));
    const result = spawnSync(process.execPath, testFiles, { cwd: scratch, env: variables, encoding: "utf8", timeout: 1500000 });
    assert.equal(result.status, 1, `${mutant.name}: ${(result.stdout + result.stderr).slice(-2000)}`);
    assert.match(result.stdout + result.stderr, /AssertionError/);
    results.push({ behavior: mutant.name, passed: 0, failed: 1 }); process.stdout.write(`proved: ${mutant.name}\n`);
  }
  await writeFile(join(scratch, "index.ts"), source);
  const fixed = spawnSync(process.execPath, testFiles, { cwd: scratch, env: variables, encoding: "utf8", timeout: 1500000 });
  assert.equal(fixed.status, 0, (fixed.stdout + fixed.stderr).slice(-2000));
  assert.match(fixed.stdout, /"passed":4,"failed":0/);
  const admitted = JSON.parse(fixed.stdout.trim().split("\n").at(-1)!) as { sourceSha256: string; passed: number; failed: number };
  assert.equal(admitted.sourceSha256, createHash("sha256").update(source).digest("hex"));
  const reviewedCheckoutMutated = checkoutUnchanged();
  const report = { sourceSha256: createHash("sha256").update(source).digest("hex"), mutants: results,
    fixed: { passed: 4, failed: 0 }, reviewedCheckoutMutated };
  if (process.argv[2]) {
    await writeFile(process.argv[2], JSON.stringify(report, null, 2) + "\n");
    await writeFile(process.argv[3] ?? join(dirname(process.argv[2]), "import-mirror-admission.json"), JSON.stringify(admitted, null, 2) + "\n");
  }
  process.stdout.write(JSON.stringify(report) + "\n");
}, true);
