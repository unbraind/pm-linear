/** Process environment and cleanup for tests that invoke the real pm CLI. */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";

/** Force both telemetry opt-outs, including for allowlisted child environments. */
export function cliFixtureEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...env, PM_TELEMETRY_DISABLED: "1", PM_SENTRY_DISABLED: "1" };
}

/** Run a fixture pm command synchronously, including through the Windows shim. */
export function spawnFixturePm(args: string[]) {
  const windows = process.platform === "win32";
  return spawnSync(windows ? "pm.cmd" : "pm", args, {
    encoding: "utf8",
    shell: windows,
    env: cliFixtureEnv(),
  });
}

/** Remove an owned fixture after its commands have exited, retrying transient filesystem errors. */
export function removeCliFixture(root: string): Promise<void> {
  return fs.rm(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
}

/** Verify a real command never created a spool or state directory in its isolated home. */
export function assertNoCliTelemetry(home: string, command: string): void {
  assert.equal(existsSync(join(home, ".pm-cli", "runtime", "telemetry")), false,
    `${command} must not create telemetry state`);
}
