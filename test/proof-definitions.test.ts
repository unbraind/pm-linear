import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { join } from "node:path";
import test from "node:test";
import { parse } from "@babel/eslint-parser";
import { assertUniqueAnchor, replaceOccurrence } from "./support/revert-proof.ts";
import * as estimate_recovery from "./revert-estimate-recovery.ts";
import * as estimate_snapshot from "./revert-estimate-snapshot.ts";
import * as estimate_units from "./revert-estimate-units.ts";
import * as forward_import from "./revert-forward-import.ts";
import * as import_boundaries from "./revert-import-boundaries.ts";
import * as import_isolation_budget from "./revert-import-isolation-budget.ts";
import * as import_mirror_admission from "./revert-import-mirror-admission.ts";
import * as ownership_import_parity from "./revert-ownership-import-parity.ts";
import * as preview_contract from "./revert-preview-contract.ts";
import * as sync_result_contract from "./revert-sync-result-contract.ts";
import * as toolchain_review from "./revert-toolchain-review.ts";


interface Target {
  files: readonly string[];
  pattern?: string;
}

interface ProofModule {
  proofs: readonly { source: string; before: string; name: string; testFiles: readonly string[]; pattern?: string }[];
  restored?: Target;
}

const catalog: Record<string, ProofModule> = {
  "revert-estimate-recovery.ts": estimate_recovery,
  "revert-estimate-snapshot.ts": estimate_snapshot,
  "revert-estimate-units.ts": estimate_units,
  "revert-forward-import.ts": forward_import,
  "revert-import-boundaries.ts": import_boundaries,
  "revert-import-isolation-budget.ts": import_isolation_budget,
  "revert-import-mirror-admission.ts": import_mirror_admission,
  "revert-ownership-import-parity.ts": ownership_import_parity,
  "revert-preview-contract.ts": preview_contract,
  "revert-sync-result-contract.ts": sync_result_contract,
  "revert-toolchain-review.ts": toolchain_review,
};

/** Read literal top-level node:test names without importing or executing a test file. */
function testNames(source: string): string[] {
  const { body } = parse(stripTypeScriptTypes(source), {
    sourceType: "module", requireConfigFile: false,
    babelOptions: { babelrc: false, configFile: false },
  });
  const names: string[] = [];
  for (const statement of body) {
    if (statement.type !== "ExpressionStatement" || statement.expression.type !== "CallExpression") continue;
    const { callee, arguments: [name] } = statement.expression;
    if (callee.type === "Identifier" && callee.name === "test" && name?.type === "Literal" && typeof name.value === "string") {
      names.push(name.value);
    }
  }
  return names;
}

test("every revert script has current anchors and named tests", () => {
  const root = join(import.meta.dirname, "..");
  const scripts = readdirSync(import.meta.dirname).filter((file) => /^revert-.+\.ts$/.test(file)).sort();
  assert.deepEqual(scripts, Object.keys(catalog).sort(), "register every revert script in the proof catalog");
  const names = new Map<string, string[]>();

  /** Check every file in a selection and confirm its pattern selects a registered test. */
  function checkTarget({ files, pattern }: Target, label: string): void {
    assert.ok(files.length, `${label}: no test files`);
    for (const file of files) {
      if (!names.has(file)) {
        const source = readFileSync(join(root, file), "utf8");
        names.set(file, file.endsWith(".test.ts") ? testNames(source) : []);
      }
    }
    if (pattern === undefined) return;
    const matcher = new RegExp(pattern);
    assert.ok(files.some((file) => names.get(file)?.some((title) => matcher.test(title))),
      `${label}: no test in ${files.join(", ")} matches ${pattern}`);
  }

  for (const [script, { proofs, restored }] of Object.entries(catalog)) {
    assert.ok(proofs.length, `${script}: no mutations`);
    for (const { source, before, name, testFiles, pattern } of proofs) {
      const label = `${script}: ${name}`;
      assertUniqueAnchor(readFileSync(join(root, source), "utf8"), before, `${label} in ${source}`);
      checkTarget({ files: testFiles, pattern }, label);
    }
    if (restored) checkTarget(restored, `${script}: restored source`);
  }
});


test("multiline proof anchors preserve surrounding CRLF text", () => {
  const source = "head\r\nfirst\r\nsecond\r\ntail";
  assertUniqueAnchor(source, "first\nsecond", "CRLF proof");
  assert.equal(replaceOccurrence(source, "first\nsecond", "replacement", "CRLF proof"), "head\r\nreplacement\r\ntail");
});
