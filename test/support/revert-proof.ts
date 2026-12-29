/** Disposable source copies and common behavioral-reversion receipts. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { devNull, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { checkoutState } from "../checkout-state.ts";

/** Copy only the requested inputs, plus test helpers, and clean up the owned copy. */
export async function withRevertWorkspace(
  prefix: string,
  files: string[],
  run: (source: string, scratch: string, unchanged: () => boolean) => Promise<void>,
  retry = false,
): Promise<void> {
  const source = resolve(import.meta.dirname, "../..");
  const before = checkoutState(source);
  const scratch = await mkdtemp(join(tmpdir(), prefix));
  /** Recheck the checkout after running both reverted and original implementations. */
  const unchanged = () => {
    assert.equal(checkoutState(source), before, "The harness must not change the reviewed checkout.");
    return false;
  };
  try {
    await writeFile(join(scratch, "package.json"), '{"type":"module"}\n');
    // The modules of the package lie beside its entry; a proof writes the changed ones over these copies.
    const modules = (await readdir(source)).filter((file) => file.endsWith(".ts"));
    for (const file of [...modules, ...files, "test/support"]) {
      await mkdir(dirname(join(scratch, file)), { recursive: true });
      await cp(join(source, file), join(scratch, file), { recursive: true });
    }
    await symlink(join(source, "node_modules"), join(scratch, "node_modules"), "dir");
    await run(source, scratch, unchanged);
  } finally {
    await rm(scratch, { recursive: true, force: true, ...(retry ? { maxRetries: 10, retryDelay: 500 } : {}) });
  }
}

/** Construct a credential-free environment for workspace tests in a disposable copy. */
export function revertEnvironment(scratch: string, overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH ?? "", HOME: scratch, NPM_CONFIG_USERCONFIG: devNull,
    GIT_CEILING_DIRECTORIES: tmpdir(), PM_TELEMETRY_DISABLED: "1", PM_SENTRY_DISABLED: "1",
    ...overrides,
  };
}

/** Run exactly the selected tests in one process at a time. */
export function runRevertTests(cwd: string, env: NodeJS.ProcessEnv, files: string[], pattern?: string, timeout = 600000) {
  const args = ["--test", "--test-concurrency=1", "--test-reporter=tap"];
  if (pattern !== undefined) args.push(`--test-name-pattern=${pattern}`);
  return spawnSync(process.execPath, [...args, ...files], { cwd, env, encoding: "utf8", timeout });
}

/** Find one literal anchor on LF or CRLF checkouts, including overlapping matches. */
export function assertUniqueAnchor(source: string, anchor: string, label: string): { offset: number; length: number } {
  const pattern = anchor.split(/\r?\n/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\r?\\n");
  const matches = source.matchAll(new RegExp(`(?=(${pattern}))`, "g"));
  const first = matches.next().value;
  const count = first === undefined ? "none" : matches.next().done ? "one" : "multiple";
  assert.ok(anchor.length > 0 && first?.index !== undefined && count === "one", `${label}: expected exactly one anchor, found ${count}: ${anchor}`);
  return { offset: first.index, length: first[1].length };
}

/** Replace exactly one intended occurrence so a drifted mutation fails loudly. */
export function replaceOccurrence(original: string, before: string, after: string, name: string): string {
  const { offset, length } = assertUniqueAnchor(original, before, name);
  assert.notEqual(before, after, `${name}: mutation must change the source`);
  return original.slice(0, offset) + after + original.slice(offset + length);
}

/** Check that a mutation ran and failed for the expected behavioral reason. */
export function assertReverted(run: ReturnType<typeof runRevertTests>, name: string, failure: string | RegExp): void {
  const output = run.stdout + run.stderr;
  assert.equal(run.status, 1, `${name}: behavioral revert must fail; ${output.slice(-2000)}`);
  if (typeof failure === "string") assert.ok(output.includes(failure), name);
  else assert.match(output, failure);
}

/** Check the restored behavior and retain the expected test count. */
export function assertFixed(run: ReturnType<typeof runRevertTests>, count: number): void {
  assert.equal(run.status, 0, (run.stdout + run.stderr).slice(-3000));
  assert.match(run.stdout, new RegExp(`^(?:#|ℹ) tests ${count}$`, "m"));
}

/** Emit the machine-readable receipt, optionally also saving the requested file. */
export async function writeRevertReport(report: object): Promise<void> {
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(report, null, 2) + "\n");
  process.stdout.write(JSON.stringify(report) + "\n");
}

/** One mutation against an authored file and the selected case that must reject it. */
export interface SourceRevert {
  readonly name: string;
  readonly before: string;
  readonly after: string;
  readonly pattern?: string;
  readonly failure?: string | RegExp;
}

/** Replace the selected behavior in an owned copy, then execute its acceptance case. */
export async function proveSourceReverts(
  scratch: string,
  mutants: readonly SourceRevert[],
  testFiles: string[],
  failure: string | RegExp = /AssertionError/,
  defaultPattern?: string,
) {
  const path = join(scratch, "index.ts");
  const original = await readFile(path, "utf8");
  const variables = revertEnvironment(scratch);
  const receipts = [];
  for (const mutant of mutants) {
    await writeFile(path, replaceOccurrence(original, mutant.before, mutant.after, mutant.name));
    const run = runRevertTests(scratch, variables, testFiles, mutant.pattern ?? defaultPattern);
    assertReverted(run, mutant.name, mutant.failure ?? failure);
    receipts.push(revertedReceipt(mutant.name));
  }
  await writeFile(path, original);
  return receipts;
}

/** Represent a checked failing mutation consistently across proof scripts. */
export function revertedReceipt(name: string) {
  return { revertedBehavior: name, passed: 0, failed: 1 };
}

/** Verify a changed source copy exposes the expected assertion in the named case. */
export function proveBehavioralFailure(
  scratch: string, variables: NodeJS.ProcessEnv, files: string[], mutant: { name: string; pattern: string },
) {
  const run = runRevertTests(scratch, variables, files, mutant.pattern);
  assertReverted(run, mutant.name, /AssertionError/);
  return revertedReceipt(mutant.name);
}

/** Test each file mutation in isolation and restore that file before the next case. */
export async function proveFileReverts(
  scratch: string,
  variables: NodeJS.ProcessEnv,
  mutants: readonly (SourceRevert & { source: string; pattern: string; testFiles: string[] })[],
) {
  const results = [];
  for (const mutant of mutants) {
    const path = join(scratch, mutant.source);
    const original = await readFile(path, "utf8");
    try {
      await writeFile(path, replaceOccurrence(original, mutant.before, mutant.after, mutant.name));
      results.push(proveBehavioralFailure(scratch, variables, mutant.testFiles, mutant));
    } finally {
      await writeFile(path, original);
    }
  }
  return results;
}

/** Confirm the restored tests passed before writing a standard proof receipt. */
export async function reportRestored(
  cwd: string,
  variables: NodeJS.ProcessEnv,
  restored: { files: string[]; pattern: string },
  count: number,
  reverted: readonly object[],
  checkoutUnchanged: () => boolean,
): Promise<void> {
  const fixed = runRevertTests(cwd, variables, restored.files, restored.pattern);
  assertFixed(fixed, count);
  const reviewedCheckoutMutated = checkoutUnchanged();
  await writeRevertReport({ reverted, fixed: { passed: count, failed: 0 }, reviewedCheckoutMutated });
}
