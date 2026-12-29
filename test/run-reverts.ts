/** Run every revert script in order with the current Node runtime. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const scripts = readdirSync(import.meta.dirname).filter((file) => /^revert-.+\.ts$/.test(file)).sort();
assert.ok(scripts.length > 0, "No revert scripts found");

for (const script of scripts) {
  console.log(script);
  // Each proof owns its test timeouts and workspace cleanup.
  const result = spawnSync(process.execPath, [join(import.meta.dirname, script)], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    console.error(`${script} failed (${result.signal ?? result.status})`);
    process.exitCode = result.status ?? 1;
    break;
  }
}
