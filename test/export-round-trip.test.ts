/** An export and a sync that follow each other change nothing that nobody changed. */
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { itemToLinearPayload } from "../index.ts";
import { issue } from "./support/linear-fixtures.ts";
import { rememberingLinear } from "./support/remembering-linear.ts";

test("a second push updates the issue that the first one created", async (t) => {
  const { pm, push, sync, items, issues, titles } = await rememberingLinear(t, [issue("ENG-1")]);
  await sync();
  pm("create", "task", "Only in pm", "--description", "Why we do this");
  const { created, updated } = await push();
  assert.deepEqual([created, updated], [1, 1]);
  const again = await push();
  assert.deepEqual([again.created, again.updated, titles()], [0, 2, ["Title ENG-1", "Only in pm"]]);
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

test("an issue that an earlier push could not link is linked by the next one", async (t) => {
  const { pm, push, issues, items } = await rememberingLinear(t, []);
  const { id } = pm("create", "task", "Once");
  issues.push(issue("ENG-1", { id: itemToLinearPayload(pm("get", id, "--full").item).newId! }));
  assert.deepEqual([(await push()).created, issues.length], [1, 1]);
  assert.match(items()[0]!.description, /linear_url=\S+\/ENG-1$/);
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

test("a title that older pushes repeated the identifier in becomes clean", () => {
  const description = "[linear] linear_id=uuid linear_url=https://linear.app/acme/issue/ENG-1/sign-in";
  const title = (text: string, link = description) => itemToLinearPayload({ id: "pm-1", title: text, description: link }).title;
  assert.equal(title("[ENG-1] [ENG-1] Sign in"), "Sign in");
  assert.equal(title("[ENG-2] Sign in"), "[ENG-2] Sign in", "another identifier belongs to the title");
  assert.equal(title("[ENG-1] Sign in", "[linear] linear_id=uuid"), "[ENG-1] Sign in", "without an address nothing is known");
});
