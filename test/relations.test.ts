/** Parents, blockers and related issues of Linear become relations of the items, and a sync touches only its own. */
import assert from "node:assert/strict";
import test from "node:test";
import { BUILTIN_RELATIONSHIP_KINDS, RelationshipKindRegistry } from "@unbrained/pm-cli/sdk";
import type { LinearIssue, LinearRelationReport } from "../index.ts";
import { linearBlockers, planRelations } from "../relations.ts";
import { issue } from "./support/linear-fixtures.ts";
import { rememberingLinear } from "./support/remembering-linear.ts";

/** Another issue as Linear names it beside a relation. */
const other = (key: string) => ({ id: `uuid-${key.toLowerCase()}`, identifier: key });

/** An issue below a parent, with the relations that others have to it, such as "blocks ENG-1" from the blocker ENG-1. */
function related(key: string, parent?: string, ...relations: string[]): LinearIssue {
  const nodes = relations.map((text) => text.split(" ") as [string, string]).map(([type, from]) => ({ type, issue: other(from) }));
  return issue(key, { parent: parent ? other(parent) : null, inverseRelations: { nodes, pageInfo: { hasNextPage: false } } });
}

type Linear = Awaited<ReturnType<typeof rememberingLinear>>;

/** The relations of every item by the keys of the issues, as "parent ENG-1" and "blocked_by ENG-1". */
function graph({ pm }: Linear): Record<string, string[]> {
  const items = (pm("list-all").items as Array<{ id: string }>).map(({ id }) => pm("get", id, "--full").item as { id: string; title: string; parent?: string; dependencies?: Array<{ id: string; kind: string }> });
  const name = (id: string) => { const { title } = items.find((item) => item.id === id)!; return /^\[(.*?)\]/.exec(title)?.[1] ?? title; };
  return Object.fromEntries(items.map(({ id, parent, dependencies = [] }) => [name(id), [...(parent ? [`parent ${name(parent)}`] : []), ...dependencies.map((row) => `${row.kind} ${name(row.id)}`)].sort()]));
}

/** The id of the item of an issue. */
const itemId = ({ items }: Linear, key: string) => items().find(({ title }) => title.startsWith(`[${key}]`))!.id;

/** What a sync tells about relations: written, removed, left out. */
const told = ({ relations = 0, relations_removed = 0, relations_left_out }: LinearRelationReport) => [relations, relations_removed, relations_left_out?.count ?? 0];

test("a sync brings the hierarchy and the blockers, and a second one changes nothing", async (t) => {
  const linear = await rememberingLinear(t, [related("ENG-1"), related("ENG-2", "ENG-1", "blocks ENG-3", "duplicate ENG-4"), related("ENG-3", "ENG-1"), related("ENG-4", "ENG-9", "related ENG-3", "blocks OPS-1", "similar ENG-1")]);
  const dry = await linear.sync({ "dry-run": true, "forward-only": true }) as LinearRelationReport;
  assert.deepEqual([told(dry), graph(linear)], [[4, 0, 2], {}], "a dry run tells what it would do");
  const first = await linear.sync() as LinearRelationReport;
  assert.deepEqual([told(first), first.relations_left_out!.relations], [[4, 0, 2], [
    { key: "ENG-4", other: "ENG-9", relation: "parent", reason: "not in the tracker" },
    { key: "ENG-4", other: "OPS-1", relation: "blocks", reason: "not in the tracker" },
  ]]);
  const expected = { "ENG-1": [], "ENG-2": ["blocked_by ENG-3", "parent ENG-1"], "ENG-3": ["parent ENG-1"], "ENG-4": ["related ENG-3"] };
  assert.deepEqual(graph(linear), expected);
  assert.deepEqual([told(await linear.sync() as LinearRelationReport), graph(linear)], [[0, 0, 2], expected]);
  // Relations are no fields that a push sends back.
  const { updated } = await linear.push();
  assert.deepEqual([updated, linear.sent], [0, []]);
});

test("a sync removes what Linear no longer has, and keeps what somebody made in pm", async (t) => {
  const linear = await rememberingLinear(t, [related("ENG-1"), related("ENG-2", "ENG-1", "blocks ENG-1", "blocks ENG-3"), related("ENG-3")]);
  await linear.sync();
  const { pm, issues, items } = linear, id = (key: string) => itemId(linear, key);
  pm("create", "task", "Only in pm");
  pm("update", id("ENG-2"), "--dep", `id=${items().find(({ title }) => title === "Only in pm")!.id},kind=blocked_by`);
  pm("update", id("ENG-3"), "--dep", `id=${id("ENG-1")},kind=blocked_by`, "--parent", id("ENG-1"));
  issues[1] = related("ENG-2", "ENG-3", "blocks ENG-1");
  assert.deepEqual(told(await linear.sync() as LinearRelationReport), [1, 1, 0]);
  assert.deepEqual(graph(linear), { "ENG-1": [], "ENG-2": ["blocked_by ENG-1", "blocked_by Only in pm", "parent ENG-3"], "ENG-3": ["blocked_by ENG-1", "parent ENG-1"], "Only in pm": [] });
  // Of a list that Linear cut, nothing is missing for sure.
  issues[1]!.inverseRelations = { nodes: [], pageInfo: { hasNextPage: true } };
  assert.deepEqual(told(await linear.sync() as LinearRelationReport), [0, 0, 0]);
});

test("a parent that Linear takes away is taken away, and one from pm is not", async (t) => {
  const linear = await rememberingLinear(t, [related("ENG-1"), related("ENG-2", "ENG-1"), related("ENG-3")]);
  await linear.sync();
  const { pm, issues } = linear, id = (key: string) => itemId(linear, key);
  pm("update", id("ENG-3"), "--parent", id("ENG-1"));
  issues[1] = related("ENG-2");
  assert.deepEqual([told(await linear.sync() as LinearRelationReport), graph(linear)], [[0, 1, 0], { "ENG-1": [], "ENG-2": [], "ENG-3": ["parent ENG-1"] }]);
  assert.deepEqual(told(await linear.sync() as LinearRelationReport), [0, 0, 0]);
});

test("the note about a parent from Linear survives a sync that does not write the parent", async (t) => {
  const linear = await rememberingLinear(t, [related("ENG-1"), related("ENG-2", "ENG-1")]);
  await linear.sync();
  linear.issues[1] = { ...related("ENG-2"), title: "Renamed" };
  assert.deepEqual(told(await linear.sync({ map: "parent=ignore" }) as LinearRelationReport), [0, 0, 0]);
  // Linear moves the issue below one that is not here: the old parent stays until the new one arrives.
  linear.issues[1] = related("ENG-2", "OPS-7");
  assert.deepEqual([told(await linear.sync() as LinearRelationReport), graph(linear)["ENG-2"]], [[0, 0, 1], ["parent ENG-1"]]);
  linear.issues[1] = related("ENG-2");
  assert.deepEqual([told(await linear.sync() as LinearRelationReport), graph(linear)["ENG-2"]], [[0, 1, 0], []]);
});

test("a parent that somebody chose in pm stays, also when it is the one that Linear had", async (t) => {
  const linear = await rememberingLinear(t, [related("ENG-1"), related("ENG-2", "ENG-1"), related("ENG-3")]);
  await linear.sync();
  linear.issues[1] = related("ENG-2");
  for (const parent of ["ENG-3", "ENG-1"]) {
    linear.pm("update", itemId(linear, "ENG-2"), "--parent", itemId(linear, parent));
    assert.deepEqual([told(await linear.sync() as LinearRelationReport), graph(linear)["ENG-2"]], [[0, 0, 0], [`parent ${parent}`]]);
  }
});

test("a note about an old parent that pm does not let go of holds nothing up", async (t) => {
  const linear = await rememberingLinear(t, [related("ENG-1"), related("ENG-2", "ENG-1"), related("ENG-3", "ENG-2")]);
  await linear.sync();
  const id = itemId(linear, "ENG-2"), said: string[] = [];
  linear.pm("update", id, "--unset", "parent");
  // Nobody else may change the item now. Its fields equal those of the issue, so the sync has no reason to.
  linear.pm("claim", id, "--start", "--author", "somebody-else");
  linear.pm("config", "project", "set", "governance-ownership-enforcement", "strict");
  linear.issues[1] = { ...related("ENG-2"), assignee: { name: "somebody-else", email: "somebody-else" } };
  linear.issues[2] = { ...related("ENG-3", "ENG-2"), title: "Renamed" };
  t.mock.method(console, "error", (line: string) => { said.push(line); });
  const result = await linear.sync() as LinearRelationReport & { updated: number; skipped: number };
  assert.deepEqual([result.updated, result.skipped, told(result)], [1, 0, [0, 0, 0]]);
  assert.match(said.join("\n"), /Kept the note about the old parent of ENG-2: /);
});

test("a start with an incomplete list keeps the blockers that Linear did not show", async (t) => {
  const todo = { name: "Todo", type: "unstarted" };
  const linear = await rememberingLinear(t, [{ ...related("ENG-1"), state: todo }, { ...related("ENG-2"), state: todo }, { ...related("ENG-3", undefined, "blocks ENG-1", "blocks ENG-2"), state: todo }]);
  await linear.sync();
  const cut = related("ENG-3", undefined, "blocks ENG-2");
  linear.issues[2] = { ...cut, inverseRelations: { nodes: [...cut.inverseRelations!.nodes, { type: "blocks", issue: null }], pageInfo: { hasNextPage: false } } };
  assert.deepEqual([told(await linear.sync() as LinearRelationReport), graph(linear)["ENG-3"]], [[0, 0, 0], ["blocked_by ENG-1", "blocked_by ENG-2"]]);
  assert.equal(linear.items().find(({ title }) => title.startsWith("[ENG-3]"))!.status, "in_progress");
});

test("a hierarchy that turns around arrives, whatever the order of the issues", async (t) => {
  const linear = await rememberingLinear(t, [related("ENG-1", "ENG-2"), related("ENG-2", "ENG-3"), related("ENG-3")]);
  await linear.sync();
  assert.deepEqual(graph(linear), { "ENG-1": ["parent ENG-2"], "ENG-2": ["parent ENG-3"], "ENG-3": [] });
  linear.issues.splice(0, 3, related("ENG-3", "ENG-2"), related("ENG-2", "ENG-1"), related("ENG-1"));
  assert.deepEqual(told(await linear.sync({ "dry-run": true, "forward-only": true }) as LinearRelationReport), [2, 1, 0]);
  assert.deepEqual(told(await linear.sync() as LinearRelationReport), [2, 1, 0]);
  assert.deepEqual(graph(linear), { "ENG-1": [], "ENG-2": ["parent ENG-1"], "ENG-3": ["parent ENG-2"] });
});

test("an issue that Linear starts is started in pm, with and without its blocker", async (t) => {
  const todo = { name: "Todo", type: "unstarted" }, started = { name: "In Progress", type: "started" };
  const linear = await rememberingLinear(t, [{ ...related("ENG-1"), state: todo }, { ...related("ENG-2", undefined, "blocks ENG-1"), state: todo }, { ...related("ENG-3", undefined, "blocks ENG-1"), state: todo }]);
  await linear.sync();
  linear.issues[1] = { ...related("ENG-2"), state: started };
  linear.issues[2] = { ...related("ENG-3", undefined, "blocks ENG-1"), state: started };
  const result = await linear.sync() as LinearRelationReport & { updated: number };
  assert.deepEqual([result.updated, told(result)], [2, [0, 1, 0]], "a blocker that stays is no change");
  assert.deepEqual(graph(linear), { "ENG-1": [], "ENG-2": [], "ENG-3": ["blocked_by ENG-1"] });
  assert.deepEqual(linear.items().map(({ status }) => status).sort(), ["in_progress", "in_progress", "open"]);
});

test("a blocker from pm still refuses a start, and the item keeps all its blockers", async (t) => {
  const todo = { name: "Todo", type: "unstarted" };
  const linear = await rememberingLinear(t, [{ ...related("ENG-1"), state: todo }, { ...related("ENG-2", undefined, "blocks ENG-1"), state: todo }]);
  await linear.sync();
  linear.pm("create", "task", "Only in pm");
  linear.pm("update", itemId(linear, "ENG-2"), "--dep", `id=${linear.items().find(({ title }) => title === "Only in pm")!.id},kind=blocked_by`);
  linear.issues[1] = related("ENG-2", undefined, "blocks ENG-1");
  t.mock.method(console, "error", () => {});
  const result = await linear.sync() as LinearRelationReport & { skipped: number };
  assert.deepEqual([result.skipped, told(result)], [1, [0, 0, 0]]);
  assert.deepEqual(graph(linear)["ENG-2"], ["blocked_by ENG-1", "blocked_by Only in pm"]);
});

test("an issue that the key may not see says nothing about the relations", async (t) => {
  const linear = await rememberingLinear(t, [related("ENG-1"), related("ENG-2", undefined, "blocks ENG-1")]);
  await linear.sync();
  linear.issues[1]!.inverseRelations = { nodes: [{ type: "blocks", issue: null }], pageInfo: { hasNextPage: false } };
  assert.deepEqual([told(await linear.sync() as LinearRelationReport), graph(linear)["ENG-2"]], [[0, 0, 0], ["blocked_by ENG-1"]]);
});

test("the map turns parents and relations off", async (t) => {
  const linear = await rememberingLinear(t, [related("ENG-1"), related("ENG-2", "ENG-1", "blocks ENG-1")]);
  assert.deepEqual([told(await linear.sync({ map: "parent=ignore,relations=ignore" }) as LinearRelationReport), graph(linear)], [[0, 0, 0], { "ENG-1": [], "ENG-2": [] }]);
  await linear.sync({ map: "relations=ignore" });
  assert.deepEqual(graph(linear)["ENG-2"], ["parent ENG-1"]);
});

test("a relation that pm refuses is left out, and the others of the item are written", async (t) => {
  const linear = await rememberingLinear(t, [related("ENG-1", "ENG-2"), related("ENG-2", "ENG-1", "related ENG-1")]);
  const said: string[] = [];
  t.mock.method(console, "error", (line: string) => { said.push(line); });
  const result = await linear.sync() as LinearRelationReport;
  assert.deepEqual([told(result), result.relations_left_out!.relations], [[2, 0, 1], [{ key: "ENG-2", other: "ENG-1", relation: "parent", reason: "refused by pm" }]]);
  assert.deepEqual(graph(linear), { "ENG-1": ["parent ENG-2"], "ENG-2": ["related ENG-1"] });
  assert.match(said.join("\n"), /Left out the relation "parent" of ENG-2 to ENG-1: .*cycle/);
});

test("the planner uses the kinds of the registry and never guesses about an item without a link", () => {
  const items = { a: { id: "pm-a", dependencies: [{ id: "pm-x", kind: "blocked_by", source_kind: "linear" }, { kind: "blocked_by", source_kind: "linear" }] }, b: { id: "pm-b" } };
  const plan = (registry: RelationshipKindRegistry, linearIdOf: (id: string) => string | undefined) => planRelations(
    [{ id: "a", identifier: "ENG-1", inverseRelations: { nodes: [{ type: "blocks", issue: { id: "b", identifier: "ENG-2" } }], pageInfo: { hasNextPage: false } } }, { id: "gone", identifier: "ENG-3" }, { id: "b", identifier: "ENG-2" }],
    (id) => items[id as "a" | "b"], linearIdOf, registry, () => false);
  const without = new RelationshipKindRegistry(BUILTIN_RELATIONSHIP_KINDS.filter(({ kind }) => kind !== "blocked_by"));
  assert.deepEqual(plan(without, () => undefined), { changes: [], leftOut: [{ key: "ENG-1", other: "ENG-2", relation: "blocks", reason: "no pm kind" }] });
  const { changes } = plan(new RelationshipKindRegistry(), (id) => id === "pm-x" ? "x" : undefined);
  assert.deepEqual(changes.map(({ options }) => options), [{ dep: ["id=pm-b,kind=blocked_by,source_kind=linear"] }, { depRemove: ["id=pm-x,kind=blocked_by,source_kind=linear"] }]);
  assert.deepEqual(linearBlockers(items.a), ["id=pm-x,kind=blocked_by,source_kind=linear"], "a row without an id names no blocker");
  assert.equal(plan(new RelationshipKindRegistry(), () => undefined).changes.length, 1, "nobody knows which issue the old target was");
});
