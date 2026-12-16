import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { cliFixtureEnv, removeCliFixture } from "./support/cli-fixture.ts";

test("the CLI fixture forces both opt-outs over child environment overrides", () => {
  const child = spawnSync(process.execPath, ["--eval", `
    console.log(JSON.stringify([process.env.PM_TELEMETRY_DISABLED, process.env.PM_SENTRY_DISABLED]));
  `], {
    encoding: "utf8",
    env: cliFixtureEnv({
      NODE_OPTIONS: process.env.NODE_OPTIONS,
      PM_TELEMETRY_DISABLED: "0",
      PM_SENTRY_DISABLED: "0",
    }),
  });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), ["1", "1"]);
});

test("CLI fixture cleanup awaits removal with bounded retries", async (t) => {
  const root = await fs.mkdtemp(join(tmpdir(), "linear-cli-cleanup-"));
  const remove = fs.rm;
  t.after(() => remove(root, { recursive: true, force: true }));
  const observed = t.mock.method(fs, "rm", remove);
  await fs.writeFile(join(root, "fixture"), "state");
  await removeCliFixture(root);
  assert.equal(observed.mock.callCount(), 1);
  assert.deepEqual(observed.mock.calls[0].arguments, [
    root, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 },
  ]);
  await assert.rejects(fs.stat(root), { code: "ENOENT" });
});
