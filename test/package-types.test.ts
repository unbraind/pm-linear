/** Items of a type from another package take part in every direction, and that package's hooks stay quiet. */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { previewLinearOwnership, syncLinearIssues } from "../index.ts";
import { issue } from "./support/linear-fixtures.ts";
import { rememberingLinear } from "./support/remembering-linear.ts";

/** A tracker with a plant. Its package needs the link to the host SDK, like most packages, and its hooks leave a mark. */
async function garden(t: TestContext, issues: Parameters<typeof rememberingLinear>[1] = []) {
  const linear = await rememberingLinear(t, issues);
  const folder = join(linear.root, "extensions/garden"), mark = join(linear.root, "..", `hook-${process.pid}-${Date.now()}`);
  t.after(() => rmSync(mark, { force: true }));
  mkdirSync(join(folder, "node_modules/@unbrained"), { recursive: true });
  symlinkSync(fileURLToPath(new URL("../node_modules/@unbrained/pm-cli", import.meta.url)), join(folder, "node_modules/@unbrained/pm-cli"), "dir");
  writeFileSync(join(folder, "manifest.json"), JSON.stringify({ name: "garden", version: "1.0.0", entry: "index.js", capabilities: ["schema", "hooks"] }));
  writeFileSync(join(folder, "package.json"), JSON.stringify({ type: "module" }));
  writeFileSync(join(folder, "index.js"), `import { writeFileSync } from "node:fs";
import { defineExtension } from "@unbrained/pm-cli/sdk";
/** Leave a mark. */
const mark = () => writeFileSync(${JSON.stringify(mark)}, "");
export default defineExtension({ activate(api) { api.registerItemTypes([{ name: "Plant", folder: "plants" }]); api.hooks.onRead(mark); api.hooks.onWrite(mark); } });`);
  const { id } = linear.pm("create", "plant", "Tomato", "--description", "Red") as { id: string };
  /** Run work of this package, and require that no hook of the garden ran. */
  const quiet = async <T>(run: () => Promise<T>): Promise<T> => {
    rmSync(mark, { force: true });
    const result = await run();
    assert.equal(existsSync(mark), false, "no hook of the other package runs");
    return result;
  };
  return { ...linear, id, quiet };
}

/** Every file of a tracker with its content and time. */
const files = (root: string): string[] => readdirSync(root, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name)).sort().map((path) => `${path} ${statSync(path).mtimeMs} ${readFileSync(path, "base64")}`);

test("a push links an item of a package type, and the next one does not create it again", async (t) => {
  const { push, items, issues, quiet } = await garden(t);
  assert.deepEqual([(await quiet(push)).created, issues.length], [1, 1]);
  assert.match(items()[0]!.description, /^\[linear\] linear_id=\S+ linear_url=\S+\/ENG-1\n\nRed$/);
  const { created, unchanged } = await quiet(push);
  assert.deepEqual([created, unchanged, issues.length], [0, 1, 1]);
});

for (const [name, change, seen] of [
  ["updates", { title: "Cherry tomato" }, { title: "[ENG-1] Cherry tomato", status: "open" }],
  ["closes", { state: { name: "Done", type: "completed" } }, { title: "[ENG-1] Tomato", status: "closed" }],
] as const) test(`a sync ${name} a linked item of a package type`, async (t) => {
  const { sync, push, items, issues, quiet } = await garden(t);
  await push();
  Object.assign(issues[0]!, change);
  const result = await quiet(sync) as { updated: number; importResults: Array<{ code?: string }> };
  assert.deepEqual([result.updated, result.importResults.map(({ code }) => code)], [1, [undefined]]);
  assert.deepEqual(items().map(({ title, status }) => ({ title, status })), [seen]);
});

test("the SDK functions find an item of a package type outside of a running pm", async (t) => {
  const { pm, root, id, items, quiet, connected } = await garden(t, [issue("ENG-1")]);
  pm("update", id, "--description", "[linear] linear_id=uuid-eng-1");
  const { updated } = await quiet(() => connected(() => syncLinearIssues({ team: "ENG", limit: 10 }, root)));
  assert.deepEqual([updated, items().map(({ title }) => title)], [1, ["[ENG-1] Title ENG-1"]]);
});

test("the isolated preview reads an item of a package type and leaves the tracker as it is", async (t) => {
  const { pm, root, id, quiet, connected } = await garden(t, [issue("ENG-1")]);
  pm("update", id, "--description", "[linear] linear_id=uuid-eng-1");
  const before = files(root);
  const { ok } = await quiet(() => connected(() => previewLinearOwnership({ item: id }, root)));
  assert.equal(ok, true);
  assert.deepEqual(files(root), before);
});
