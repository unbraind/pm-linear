/** Options as an agent types them, through the pinned pm and the built package. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { PmClient } from "@unbrained/pm-cli/sdk";
import { cliFixtureEnv } from "./support/cli-fixture.ts";

const packageDir = resolve(import.meta.dirname, "..");
const modules = join(packageDir, "node_modules");

test("--project-map takes no value or a map, in both commands", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "linear-bare-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const pmRoot = join(root, ".agents", "pm"), extension = join(pmRoot, "extensions", "pm-linear");
  await new PmClient({ pmRoot, cwd: root, noExtensions: true, author: "fixture" }).init("bare", { defaults: true, agentGuidance: "skip", mergeFence: false });
  await mkdir(extension, { recursive: true });
  for (const entry of ["dist", "manifest.json", "package.json"]) await cp(join(packageDir, entry), join(extension, entry), { recursive: true });
  await symlink(modules, join(extension, "node_modules"), "junction");
  /** The plan of a dry run, which sends nothing. */
  const plan = (command: string, ...args: string[]) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [join(modules, "@unbrained/pm-cli/dist/cli.js"), "--pm-path", pmRoot, "linear", command, "--team", "ENG", "--dry-run", "--json", ...args], { cwd: root, encoding: "utf8", env: cliFixtureEnv({ HOME: root, PATH: process.env.PATH }) });
    assert.equal(status, 0, stderr);
    return (JSON.parse(stdout) as { projectMap: { enabled: boolean; passthrough: boolean } }).projectMap;
  };
  for (const command of ["sync", "import"]) {
    const { enabled, passthrough } = plan(command, "--project-map");
    assert.deepEqual([enabled, passthrough], [true, true], command);
    assert.equal(plan(command, "--project-map", "--limit", "3").passthrough, true, "the next option is no value");
    const mapped = plan(command, "--project-map", "Mobile App=mobile");
    assert.deepEqual([mapped.enabled, mapped.passthrough], [true, false]);
    assert.equal(plan(command).enabled, false);
  }
});
