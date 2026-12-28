/** What a sync does with the fields that `--map <field>=ignore` leaves to pm. */
import assert from "node:assert/strict";
import http from "node:http";
import test, { type TestContext } from "node:test";
import { type LinearIssue, buildItemPlan, parseFieldMap } from "../index.ts";
import { spawnFixturePm } from "./support/cli-fixture.ts";
import {
  closeServer, defaultSchemaResponse, getPort, issue, issuesPage, listen, makeHarnessGetter, managedWorkspace, onBody, withLinearEnv, workspaceDispatch,
} from "./support/linear-fixtures.ts";

const REMOTE = issue("ENG-1", { assignee: { name: "Ada", email: null } as LinearIssue["assignee"] });
const getHarness = makeHarnessGetter();

/** A tracker with one item from Linear that someone changed in pm, and a way to sync it again. */
async function workedItem(t: TestContext, changes: string[]) {
  const server = http.createServer((req, res) => onBody(req, (raw) => {
    const { query, variables } = JSON.parse(raw) as { query: string; variables: { key: string } };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(query.includes("query LinearSchema") ? defaultSchemaResponse(variables.key) : issuesPage([REMOTE]));
  }));
  await listen(server);
  const root = managedWorkspace(t, "pm-linear-ignored-", { close: () => closeServer(server) });
  const { command } = workspaceDispatch(await getHarness(), root);
  /** Run pm in the tracker and read its answer. */
  const pm = (...args: string[]) => {
    const { status, stdout, stderr } = spawnFixturePm(["--path", root, ...args, "--json"]);
    assert.equal(status, 0, stderr);
    return JSON.parse(stdout);
  };
  /** Sync and return the item's own words and values. */
  const sync = async (map?: string) => {
    await withLinearEnv(`http://127.0.0.1:${getPort(server)}`, async () => { await command("linear sync", { team: "ENG", ...(map ? { map } : {}) }, true); });
    const { item, body } = pm("get", pm("list-all").items[0].id, "--full");
    return { title: item.title, status: item.status, priority: item.priority, tags: item.tags, body: body ?? item.body };
  };
  await sync();
  pm("update", pm("list-all").items[0].id, ...changes);
  return sync;
}

test("an existing item keeps the values of ignored fields", async (t) => {
  const mine = { title: "My title", status: "blocked", priority: 1, tags: ["bug", "mine"], body: "My words" };
  const sync = await workedItem(t, ["--title", mine.title, "--status", mine.status, "--blocked-reason", "Waits for a key", "--priority", "1", "--add-tags", "mine", "--body", mine.body]);
  assert.deepEqual(await sync("title=ignore,description=ignore,status=ignore,priority=ignore,labels=ignore"), mine);
  assert.deepEqual(await sync("title=ignore,labels=ignore"), { ...mine, status: "in_progress", priority: 2, body: "Body ENG-1" });
  assert.deepEqual(await sync(), { title: "[ENG-1] Title ENG-1", status: "in_progress", priority: 2, tags: ["bug"], body: "Body ENG-1" }, "without it Linear decides");
});

test("an ignored status does not open a closed item again", async (t) => {
  const sync = await workedItem(t, ["--status", "closed", "--close-reason", "Done in pm"]);
  assert.equal((await sync("status=ignore")).status, "closed");
});

test("tags stay with the field that they belong to", () => {
  const remote = issue("ENG-1", { estimate: 5, customer: { name: "Acme" } as LinearIssue["customer"] });
  const before = ["mine", "estimate:3", "customer:Old"];
  /** The tags after an import with a field map. */
  const tags = (map: string, previous: string[] = before) => buildItemPlan(remote, {}, parseFieldMap(map), undefined, undefined, previous).tags.sort();
  assert.deepEqual(tags("labels=ignore"), ["customer:Acme", "estimate:5", "mine"]);
  assert.deepEqual(tags("labels=ignore", ["linear-estimate:manual"]), ["customer:Acme", "estimate:5", "linear-estimate:manual"], "not an estimate of ours");
  const labelled = { ...remote, customer: null, labels: { nodes: [{ name: "customer:VIP" }] } };
  assert.deepEqual(buildItemPlan(labelled, {}, { labels: "ignore" }, undefined, undefined, ["customer:VIP", "customer:Old"]).tags, ["customer:VIP", "estimate:5"], "a label that looks like a customer");
  assert.deepEqual(tags("estimate=ignore,customer=ignore"), ["bug", "customer:Old", "estimate:3"]);
  assert.deepEqual(tags("labels=ignore,estimate=ignore,customer=ignore", []), [], "a new item has none of them");
});
