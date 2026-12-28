/** An export and a sync that follow each other change nothing that nobody changed. */
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { itemToLinearPayload } from "../index.ts";
import { issue } from "./support/linear-fixtures.ts";
import { rememberingLinear } from "./support/remembering-linear.ts";

test("a second push updates the issue that the first one created", async (t) => {
  const { pm, push, sync, items, issues, titles } = await rememberingLinear(t, [issue("ENG-1")]);
  await sync();
  pm("create", "task", "Only in pm", "--description", "Why we do this");
  const { created, updated } = await push();
  assert.deepEqual([created, updated], [1, 0]);
  const again = await push();
  assert.deepEqual([again.created, again.unchanged, titles()], [0, 2, ["Title ENG-1", "Only in pm"]]);
  assert.equal(issues[1]!.description, "Why we do this", "the words of the item, without the link");
  await sync();
  await push();
  assert.deepEqual(titles(), ["Title ENG-1", "Only in pm"], "the identifier stays in pm");
  assert.deepEqual(items().map(({ title }) => title), ["[ENG-1] Title ENG-1", "[ENG-2] Only in pm"]);
  assert.match(items()[1]!.description, /^\[linear\] linear_id=\S+ linear_url=\S+\/ENG-2\n\nWhy we do this$/);
});

test("a closed item is linked too, and keeps description and body apart", async (t) => {
  const { pm, push, sync, items, issues } = await rememberingLinear(t, []);
  const { id } = pm("create", "task", "Finished", "--description", "In short", "--body", "At length");
  pm("close", id, "Done");
  await push();
  await sync();
  assert.deepEqual([issues[0]!.state.name, issues[0]!.description], ["Done", "At length"]);
  const [{ status, body, description }] = items();
  assert.deepEqual([status, body, description.split("\n\n")[1]], ["closed", "At length", "In short"]);
});

test("an issue whose answer got lost is found and linked", async (t) => {
  const { pm, push, issues, next, items } = await rememberingLinear(t, []);
  pm("create", "task", "Once");
  next.lose = true;
  assert.deepEqual([(await push()).created, issues.length], [1, 1]);
  assert.match(items()[0]!.description, /linear_url=\S+\/ENG-1$/);
});

/** A tracker whose push created an issue but was interrupted before it saved the link. */
async function interruptedPush(t: TestContext) {
  const linear = await rememberingLinear(t, []);
  const { id } = linear.pm("create", "task", "Once", "--description", "Why") as { id: string };
  linear.issues.push(issue("ENG-1", { id: itemToLinearPayload(linear.pm("get", id, "--full").item).newId!, title: "Once", description: "Why" }));
  return { ...linear, id };
}

test("the next push links the issue of an interrupted one and sends what changed since", async (t) => {
  const { pm, push, issues, items, id } = await interruptedPush(t);
  pm("update", id, "--title", "Once more");
  assert.deepEqual([(await push()).created, issues.length, issues[0]!.title], [1, 1, "Once more"]);
  assert.match(items()[0]!.description, /linear_url=\S+\/ENG-1\n\nWhy$/);
});

test("a sync links it as well, instead of importing a copy", async (t) => {
  const { pm, sync, push, items, issues, id } = await interruptedPush(t);
  pm("update", id, "--title", "Once more");
  await sync({ map: "description=ignore" });
  assert.deepEqual(items().map((item) => [item.id, item.title, item.body]), [[id, "Once more", "Why"]], "what changed since stays");
  const { created, updated, skipped } = await push();
  assert.deepEqual([created, updated, skipped, issues[0]!.title, issues[0]!.description], [0, 1, 0, "Once more", "Why"]);
  pm("update", id, "--body", "Because");
  await sync();
  assert.deepEqual(items().map((item) => [item.title, item.body]), [["[ENG-1] Once more", "Why"]], "from now on Linear decides");
});

test("an issue of an interrupted push is not linked twice or across teams", async (t) => {
  const { pm, push, next, issues, id } = await interruptedPush(t);
  const said: string[] = [];
  t.mock.method(console, "error", (line: string) => { said.push(line); });
  next.team = "other";
  assert.equal((await push()).skipped, 1);
  pm("create", "task", "Copy", "--description", `[linear] linear_id=${issues[0]!.id} linear_url=${issues[0]!.url}`);
  assert.deepEqual([(await push()).skipped, issues.length], [1, 1]);
  const { exportConflicts } = await push({ push: false, dryRun: true });
  assert.deepEqual(exportConflicts?.map(({ pmId }) => pmId), [id], "the preview says so too");
  assert.match(said.join("\n"), /created ENG-1 for this item in another team\. Push to that team to link it\./);
});

test("an item without any words clears the text in Linear, and indentation stays", async (t) => {
  const { pm, push, items, issues } = await rememberingLinear(t, []);
  pm("create", "task", "Code", "--description", "    indented\n\ntext");
  await push();
  assert.deepEqual([issues[0]!.description, items()[0]!.description.split("\n").slice(2)], ["    indented\n\ntext", ["    indented", "", "text"]]);
  pm("update", items()[0]!.id, "--body", "");
  await push();
  assert.equal(issues[0]!.description, "    indented\n\ntext", "the item still has these words");
  pm("update", items()[0]!.id, "--description", items()[0]!.description.split("\n")[0]!);
  await push();
  assert.equal(issues[0]!.description, "");
});

test("an issue that was not created or could not be linked is reported, and nothing is counted", async (t) => {
  const { root, pm, push, issues, next } = await rememberingLinear(t, []);
  const { id } = pm("create", "task", "Once");
  const said: string[] = [];
  t.mock.method(console, "error", (line: string) => { said.push(line); });
  next.refuse = true;
  const { created, skipped } = await push();
  assert.deepEqual([created, skipped, issues.length], [0, 1, 0]);
  next.refuse = false;
  next.during = () => { rmSync(join(root, "tasks", `${id}.toon`)); };
  const { created: linked, skipped: unlinked } = await push();
  assert.deepEqual([linked, unlinked, issues.length], [0, 1, 1]);
  assert.match(said.join("\n"), /Linear issueCreate returned no issue\..*Created ENG-1, but the item could not be linked to it: .*Push again to link it\./s);
});

test("a sync for a waiting item with a body does not read the ignored description", async (t) => {
  const { pm, sync, items, issues, id } = await interruptedPush(t);
  pm("update", id, "--body", "Mine");
  issues[0]!.description = "-";
  await sync({ map: "description=ignore" });
  assert.deepEqual(items().map((item) => [item.body, item.description.startsWith("[linear]")]), [["Mine", true]]);
});

test("a title that older pushes repeated the identifier in becomes clean", () => {
  const description = "[linear] linear_id=uuid linear_url=https://linear.app/acme/issue/ENG-1/sign-in";
  const title = (text: string, link = description) => itemToLinearPayload({ id: "pm-1", title: text, description: link }).title;
  assert.equal(title("[ENG-1] [ENG-1] Sign in"), "Sign in");
  assert.equal(title("[ENG-2] Sign in"), "[ENG-2] Sign in", "another identifier belongs to the title");
  assert.equal(title("[ENG-1] Sign in", "[linear] linear_id=uuid"), "[ENG-1] Sign in", "without an address nothing is known");
});
