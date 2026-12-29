/** Exercise the two checked-in gate launchers and their release script wiring. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  scripts: Record<string, string>;
  duplicationGate: { threshold: number; minTokens: number };
};

/** Run the checked-in wrapper against an isolated source folder, not the live checkout. */
function fixture(t: TestContext, script: string) {
  const root = mkdtempSync(join(tmpdir(), "linear-quality-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "package.json"), JSON.stringify({ type: "module", duplicationGate: packageJson.duplicationGate }));
  const path = new URL(`../scripts/${script}.ts`, import.meta.url);

  /** Evaluate the wrapper's actual output and process status. */
  function run(expectedStatus: number): string {
    const checked = spawnSync(process.execPath, [fileURLToPath(path)], { cwd: root, encoding: "utf8" });
    assert.ifError(checked.error);
    const out = checked.stdout + checked.stderr;
    assert.equal(checked.status, expectedStatus, out);
    return out;
  }

  return { root, run };
}

test("release check starts with the tracker health of CI, then runs lint and duplication after typecheck and before build", () => {
  assert.equal(packageJson.scripts.lint, "node scripts/lint.ts");
  assert.equal(packageJson.scripts.duplication, "node scripts/duplication-gate.ts");
  const steps = packageJson.scripts["release:check"].split(" && ");
  assert.equal(steps[0], "pm health --strict-exit --require-merge-drivers");
  assert.deepEqual(steps.slice(1, 5), ["typecheck", "lint", "duplication", "build"].map((step) => `npm run ${step}`));
  assert.deepEqual(packageJson.duplicationGate, { threshold: 0, minTokens: 50 });
});

test("lint launcher accepts clean TypeScript and fails on a canonical rule", (t) => {
  const { root, run } = fixture(t, "lint");
  const file = join(root, "sample.ts");
  writeFileSync(file, "export const same = (left: number, right: number) => left === right;\n");
  assert.equal(run(0), "");
  writeFileSync(file, "export const same = (left: number, right: number) => left == right;\n");
  assert.match(run(1), /eqeqeq/);
});

test("duplication launcher accepts a clean scope and fails on copied TypeScript", (t) => {
  const { root, run } = fixture(t, "duplication-gate");
  const expressions = Array.from({ length: 60 }, (_, index) => `(${index} + ${index + 100})`);
  const source = `export const values = [\n  ${expressions.join(",\n  ")}\n];\n`;
  writeFileSync(join(root, "original.ts"), source);
  assert.match(run(0), /0 clone pair\(s\)/);
  writeFileSync(join(root, "copy.ts"), source);
  assert.match(run(1), /exceeds the configured 0% threshold/);
});
