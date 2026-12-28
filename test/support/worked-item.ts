/** An item that came from Linear, was changed in pm, and can be synced again. */
import assert from "node:assert/strict";
import http from "node:http";
import type { TestContext } from "node:test";
import type { LinearIssue } from "../../index.ts";
import { spawnFixturePm } from "./cli-fixture.ts";
import {
  closeServer, defaultSchemaResponse, getPort, issuesPage, listen, makeHarnessGetter, managedWorkspace, onBody, withLinearEnv, workspaceDispatch,
} from "./linear-fixtures.ts";

const getHarness = makeHarnessGetter();

/** A tracker with one item from Linear that someone changed in pm, and a way to sync it again. */
export async function workedItem(t: TestContext, remote: LinearIssue, changes: string[]) {
  const server = http.createServer((req, res) => onBody(req, (raw) => {
    const { query, variables } = JSON.parse(raw) as { query: string; variables: { key: string } };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(query.includes("query LinearSchema") ? defaultSchemaResponse(variables.key) : issuesPage([remote]));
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
  const sync = async (options: Record<string, unknown> = {}) => {
    await withLinearEnv(`http://127.0.0.1:${getPort(server)}`, async () => { await command("linear sync", { team: "ENG", ...options }, true); });
    const { item, body } = pm("get", pm("list-all").items[0].id, "--full");
    return { title: item.title, status: item.status, priority: item.priority, tags: item.tags, body: body ?? item.body };
  };
  await sync();
  pm("update", pm("list-all").items[0].id, ...changes);
  return sync;
}
