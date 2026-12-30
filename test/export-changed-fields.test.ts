/** An export changes in Linear only what somebody changed in pm. */
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { type LinearIssue, buildImportRequestPlan } from "../index.ts";
import { issue } from "./support/linear-fixtures.ts";
import { assertAcceptedQuery, queryComplexity } from "./support/query-complexity.ts";
import { rememberingLinear } from "./support/remembering-linear.ts";

/** An issue whose values the import cannot tell from others: a state of its own, no priority, a label in upper case. */
const REVIEWED = (): LinearIssue => issue("ENG-1", {
  priority: 0, estimate: 3, dueDate: "2027-01-31", description: "Text\n", labels: { nodes: [{ name: "Bug" }] },
  state: { name: "In Review", type: "started" }, cycle: { name: "Sprint 7" },
});

/** Import the issues and return the tracker beside its Linear. */
async function synced(t: TestContext, ...issues: LinearIssue[]) {
  const linear = await rememberingLinear(t, issues);
  await linear.sync();
  return linear;
}

test("a push sends nothing for items that nobody changed", async (t) => {
  const { push, sent, issues } = await synced(t, REVIEWED(), issue("ENG-2", { state: { name: "Duplicate", type: "duplicate" } }));
  const { updated, unchanged } = await push();
  assert.deepEqual([updated, unchanged, sent, issues[0]], [0, 2, [], REVIEWED()]);
});

test("a push sends the changed fields only", async (t) => {
  const { pm, push, items, sent, issues } = await synced(t, REVIEWED());
  const { id } = items()[0]!;
  pm("update", id, "--status", "closed", "--close-reason", "Done", "--add-tags", "speed");
  await push();
  assert.deepEqual([sent.splice(0), issues[0]!.state.name, issues[0]!.labels.nodes.map(({ name }) => name)], [["labelIds stateId"], "Done", ["Bug", "Speed"]]);
  pm("update", id, "--title", "[ENG-1] New", "--priority", "1", "--body", "Other", "--deadline", "2027-02-01");
  await push();
  assert.deepEqual([sent, issues[0]!.title, issues[0]!.dueDate], [["description dueDate priority title"], "New", "2027-02-01"]);
});

test("a field that the export ignores stays as it is in Linear", async (t) => {
  const { pm, push, items, sent, issues } = await synced(t, REVIEWED());
  pm("update", items()[0]!.id, "--status", "blocked", "--blocked-reason", "Key", "--title", "New", "--body", "Other", "--priority", "1", "--add-tags", "speed");
  assert.equal((await push({ map: "title=ignore,description=ignore,status=ignore,priority=ignore,labels=ignore" })).unchanged, 1);
  assert.deepEqual([sent, issues[0]], [[], REVIEWED()]);
  pm("create", "task", "Only in pm", "--status", "in_progress");
  await push({ map: "title=ignore,status=ignore" });
  assert.deepEqual([issues[1]!.title, issues[1]!.state.name], ["Only in pm", "Todo"], "a new issue needs a title and gets Linear's first state");
});

test("an item without a known label leaves the labels alone", async (t) => {
  const { pm, push, items, issues } = await synced(t, REVIEWED());
  pm("update", items()[0]!.id, "--tags", "mine", "--title", "[ENG-1] New");
  await push();
  assert.deepEqual([issues[0]!.title, issues[0]!.labels.nodes], ["New", [{ name: "Bug" }]]);
});

test("a list of labels that Linear did not show completely is not replaced", async (t) => {
  const { pm, push, items, next, sent, issues } = await synced(t, REVIEWED());
  pm("update", items()[0]!.id, "--add-tags", "speed");
  next.moreLabels = true;
  await push();
  assert.deepEqual([sent, issues[0]!.labels.nodes], [["addedLabelIds"], [{ name: "Bug" }, { name: "Speed" }]]);
  pm("update", items()[0]!.id, "--tags", "bug");
  assert.equal((await push()).unchanged, 1, "a removed tag could belong to a label that nobody saw");
});

test("Linear accepts every query of an import with all filters and of a large push", async (t) => {
  assert.equal(queryComplexity("{ viewer { createdIssues { nodes { id title createdAt } } } }"), 66, "the example of Linear's documentation");
  const { query, variables } = buildImportRequestPlan("eng", 1000, { project: "P", assignee: "a@example.com", label: "bug", updatedSince: "P1D", state: "Todo", cycle: "7" });
  assertAcceptedQuery(query, variables);
  const { push, sent } = await synced(t, ...Array.from({ length: 65 }, (_, index) => issue(`ENG-${index + 1}`)));
  const { unchanged, skipped } = await push();
  assert.deepEqual([unchanged, skipped, sent], [65, 0, []]);
});

test("an issue of another team gets the state of its own team", async (t) => {
  const other = issue("OPS-1");
  const { pm, push, issues } = await synced(t, other);
  const { id } = pm("create", "task", "Title OPS-1", "--description", `[linear] linear_id=${other.id} linear_url=${other.url}`, "--body", "Body OPS-1", "--tags", "bug", "--priority", "2") as { id: string };
  pm("close", id, "Done");
  const { updated, skipped } = await push();
  assert.deepEqual([updated, skipped, issues[0]!.state.name], [1, 0, "Done"]);
});

test("an issue that Linear does not show is reported", async (t) => {
  const { pm, push, issues, next } = await synced(t, issue("ENG-1"));
  const said: string[] = [];
  t.mock.method(console, "error", (line: string) => { said.push(line); });
  issues.length = 0;
  assert.equal((await push()).skipped, 1);
  next.unreadable = { errors: [{ message: "Entity not found" }] };
  assert.equal((await push()).skipped, 1);
  next.unreadable = { data: {} };
  assert.equal((await push()).skipped, 1);
  pm("create", "task", "Only in pm");
  next.unreadable = [];
  await push();
  assert.equal(issues.length, 0, "a malformed answer stops the push before it writes");
  assert.match(said.join("\n"), /could not read the linked issues: the provider rejected the read.*could not read the linked issues: the answer has no issues/s);
  assert.doesNotMatch(said.join("\n"), /Entity not found/);
  assert.match(said.join("\n"), /Linear does not show the linked issue\. It was deleted, or this key cannot read it\./);
});
