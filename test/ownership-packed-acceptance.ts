import { assertNoCliTelemetry, cliFixtureEnv, removeCliFixture } from "./support/cli-fixture.ts";
import { packedHostModes } from "./support/packed-hosts.ts";
/** Exercise the packed command through five isolated package-manager host topologies. */
import { closeServer, onBody, fixtureNetwork, readOnlyQuery, respondJson, issueSchema, completePage } from "./support/linear-fixtures.ts";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { PmClient } from "@unbrained/pm-cli/sdk";
import { buildItemPlan, type LinearIssue, type LinearOwnershipReport } from "../index.ts";

const scratch = await mkdtemp(join(tmpdir(), "linear-packed-"));
const npmBin = process.platform === "win32" ? "npm.cmd" : "npm";
const bunBin = process.env.LINEAR_ACCEPTANCE_BUN ?? "bun";
const baseEnv = { PATH: process.env.PATH ?? "", LANG: "C.UTF-8", HOME: join(scratch, "home"), NPM_CONFIG_USERCONFIG: "/dev/null", npm_config_userconfig: "/dev/null", NPM_CONFIG_CACHE: join(tmpdir(), "linear-ownership-acceptance-cache"), GIT_CEILING_DIRECTORIES: tmpdir() };
const packageManifest = JSON.parse(await readFile(resolve(import.meta.dirname, "../package.json"), "utf8")) as { devDependencies: Record<string, string> };
const hostVersion = packageManifest.devDependencies["@unbrained/pm-cli"];
assert.match(hostVersion, /^\d{4}\.\d{1,2}\.\d{1,2}$/);
const hostPackage = `@unbrained/pm-cli@${hostVersion}`;
await mkdir(baseEnv.HOME, { recursive: true });
/** Capture subprocess output privately and report only failure categories or bounded CLI receipts. */
async function run(bin: string, args: string[], cwd = scratch, additions: Record<string, string> = {}, expectedExit = 0) {
  return new Promise<string>((done, fail) => {
    const child = spawn(bin, args, { cwd, env: cliFixtureEnv({ ...baseEnv, NODE_OPTIONS: process.env.NODE_OPTIONS, ...additions }), stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    child.stdout.on("data", (chunk: Buffer) => { out += chunk.toString(); });
    child.stderr.on("data", (chunk: Buffer) => { err += chunk.toString(); });
    child.on("error", fail);
    child.on("close", (code) => { if (code === expectedExit) done(out || err); else fail(new Error(`Packed acceptance command ${args[0]} failed (${code}): ${err.slice(-600)}`)); });
  });
}
const provider: LinearIssue & { updatedAt: string } = { id: "remote", identifier: "PACK-1", title: "Packed acceptance", description: "Synthetic", priority: 2,
  state: { name: "Queue", type: "unstarted" }, labels: { nodes: [], pageInfo: { hasNextPage: false } } as LinearIssue["labels"],
  dueDate: null, cycle: { name: null }, updatedAt: "2026-10-27T00:00:00Z" };
let requests = 0;
let malformedEnvelope = false;
const server = http.createServer((req, res) => {
  onBody(req, (body) => {
    const query = readOnlyQuery(body); requests++;
    const data = query.includes("LinearSchema") ? issueSchema("ENG", provider)
      : query.includes("viewer") ? { viewer: { id: "reader" } }
      : query.includes("issues(") ? { issues: { nodes: [provider], pageInfo: completePage } } : { issue: provider };
    respondJson(res, malformedEnvelope ? null : { data });
  });
});
const network = { LINEAR_PUSH_ON_WRITE: "1", ...await fixtureNetwork(server) };
try {
  process.stdout.write("packing candidate\n");
  const pack = JSON.parse(await run(npmBin, ["pack", "--json", "--pack-destination", scratch], resolve(import.meta.dirname, ".."))) as Array<{ filename: string }>;
  const tarball = join(scratch, pack[0].filename);
  await run("tar", ["-xzf", tarball, "-C", scratch]);
  const source = join(scratch, "package");
  const local = join(scratch, "local");
  process.stdout.write("installing project-local host\n");
  await run(npmBin, ["install", "--prefix", local, "--ignore-scripts", tarball, hostPackage]);
  const global = join(scratch, "npm-global");
  process.stdout.write("installing npm-global host\n");
  await run(npmBin, ["install", "--global", "--prefix", global, "--ignore-scripts", tarball, hostPackage]);
  const bunEnv = { BUN_INSTALL_GLOBAL_DIR: join(scratch, "bun-global"), BUN_INSTALL_BIN: join(scratch, "bun-bin") };
  process.stdout.write("installing bun-global host\n");
  await run(bunBin, ["add", "--global", "--ignore-scripts", tarball, hostPackage], scratch, bunEnv);
  const modes = packedHostModes(local, global, npmBin, bunBin, hostPackage, bunEnv);
  const results = [];
  for (const mode of modes) {
    provider.state = { name: "Queue", type: "unstarted" };
    provider.description = "Synthetic"; provider.assignee = undefined;
    malformedEnvelope = false;
    const tracker = join(scratch, "trackers", mode.name);
    await mkdir(tracker, { recursive: true });
    const pm = new PmClient({ pmRoot: tracker, noExtensions: true, author: "fixture" });
    await pm.init("packed");
    const plan = buildItemPlan(provider, {});
    const created = await pm.create({ ...plan, tags: plan.tags.join(","), unset: ["parent", "goal", "objective", "sprint", "release"], createMode: "progressive" });
    await run(mode.bin, [...mode.args, "--pm-path", tracker, "package", "install", source, "--project"], scratch, mode.vars);
    const offset = requests;
    const raw = await run(mode.bin, [...mode.args, "--pm-path", tracker, "linear", "ownership", "--item", created.item.id, "--json"], scratch, { ...mode.vars, ...network });
    const output = JSON.parse(raw) as LinearOwnershipReport;
    assert.equal(output.ok, true, mode.name); assert.equal(output.atomicCrossSystem, false); assert.equal(output.counts.unknown, 8); assert.equal(requests - offset, 2);
    const file = join(tracker, "acknowledged.json");
    await writeFile(file, JSON.stringify(output.observation));
    await pm.update(created.item.id, { status: "in_progress", unset: ["parent", "goal", "objective", "sprint", "release"] });
    provider.state = { name: "Blocked", type: "unstarted" };
    const args = [...mode.args, "--pm-path", tracker, "linear", "ownership", "--item", created.item.id, "--base", file];
    const conflict = JSON.parse(await run(mode.bin, [...args, "--json"], scratch, { ...mode.vars, ...network })) as LinearOwnershipReport;
    assert.equal(conflict.fields.find((field) => field.field === "status")?.decision, "conflict");
    const toon = await run(mode.bin, args, scratch, { ...mode.vars, ...network });
    assert.match(toon, /conflict/);
    const title = output.observation.fields.find((row) => row.field === "title")!;
    await writeFile(file, JSON.stringify({ ...output.observation, fields: [title, { ...title, local: "invalid" }] }));
    const duplicate = JSON.parse(await run(mode.bin, [...args, "--json"], scratch, { ...mode.vars, ...network })) as LinearOwnershipReport;
    assert.equal(duplicate.fields.find((field) => field.field === "title")?.decision, "unknown_base");
    let literalDispatches = 0;
    for (const field of ["body", "assignee"]) {
      provider.description = field === "body" ? "-" : "Synthetic";
      provider.assignee = field === "assignee" ? { name: "none", email: null } : undefined;
      for (const command of [
        ["linear", "ownership", "--item", created.item.id],
        ...[true, false].flatMap((atomic) => [
          ["linear", "sync", "--team", "ENG", ...(atomic ? ["--atomic", "--forward-only"] : [])],
          ["linear", "import", "--team", "ENG", ...(atomic ? ["--atomic", "--forward-only"] : [])],
          ["linear-sync", "import", "--team", "ENG", ...(atomic ? ["--atomic", "--forward-only"] : [])],
        ]),
      ]) for (const format of [["--json"], []]) {
        const result = await run(mode.bin, [...mode.args, "--pm-path", tracker, ...command, ...format], scratch, { ...mode.vars, ...network }, 2);
        assert.match(result, /unrepresentable_value/); assert.match(result, new RegExp(field));
        if (format.length) { const receipt = JSON.parse(result) as { code: string; field: string }; assert.equal(receipt.code, "unrepresentable_value"); assert.equal(receipt.field, field); }
        literalDispatches++;
      }
    }
    provider.description = "Synthetic"; provider.assignee = undefined;
    malformedEnvelope = true;
    const error = JSON.parse(await run(mode.bin, [...mode.args, "--pm-path", tracker, "linear", "ownership", "--item", created.item.id, "--json"], scratch, { ...mode.vars, ...network }, 2)) as { code: string; field: string };
    assert.equal(error.code, "source_invalid"); assert.equal(error.field, "response");
    // Shared transport refusals must retain their category through every packed host dispatcher.
    let sourceDispatches = 0;
    for (const command of [
      ["linear", "schema", "--team", "ENG"], ["linear", "capture", "--item", created.item.id, "--thread", "root"],
      ["linear", "closure", "--items", created.item.id], ["linear", "sync", "--team", "ENG", "--atomic", "--forward-only", "--dry-run"],
      ["linear", "import", "--team", "ENG", "--atomic", "--forward-only", "--dry-run"],
      ["linear-sync", "import", "--team", "ENG", "--atomic", "--forward-only", "--dry-run"], ["linear", "export", "--team", "ENG", "--push"],
    ]) {
      for (const format of [["--json"], []]) {
        const rawError = await run(mode.bin, [...mode.args, "--pm-path", tracker, ...command, ...format], scratch, { ...mode.vars, ...network }, 2);
        assert.match(rawError, /source_invalid/); assert.match(rawError, /response/);
        if (format.length) { const receipt = JSON.parse(rawError) as { code: string; field: string }; assert.equal(receipt.code, "source_invalid"); assert.equal(receipt.field, "response"); }
        sourceDispatches++;
      }
    }
    assertNoCliTelemetry(baseEnv.HOME, mode.name);
    results.push({ mode: mode.name, passed: true, requests: requests - offset, jsonBytes: Buffer.byteLength(raw),
      nullableCycle: true, statusConflict: true, malformedDuplicate: true, typedEnvelope: true, sourceDispatches, literalDispatches, toon: true });
    process.stdout.write(`${mode.name}: passed\n`);
  }
  const report = { packageVersion: JSON.parse(await readFile(join(source, "package.json"), "utf8")).version as string, hostVersion, modes: results };
  if (process.argv[2]) {
    await writeFile(resolve(process.argv[2]), `${JSON.stringify(report, null, 2)}\n`);
  }
} finally {
  await closeServer(server);
  await removeCliFixture(scratch);
}
