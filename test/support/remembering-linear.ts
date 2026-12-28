/** A Linear that keeps its issues between requests, for exports and syncs that follow each other. */
import assert from "node:assert/strict";
import http from "node:http";
import type { TestContext } from "node:test";
import type { LinearIssue } from "../../index.ts";
import { spawnFixturePm } from "./cli-fixture.ts";
import { closeServer, defaultSchemaResponse, getPort, issue, issuesPage, listen, makeHarnessGetter, managedWorkspace, onBody, withLinearEnv, workspaceDispatch } from "./linear-fixtures.ts";

const getHarness = makeHarnessGetter();
const STATES: Record<string, LinearIssue["state"]> = { todo: { name: "Todo", type: "unstarted" }, doing: { name: "In Progress", type: "started" }, done: { name: "Done", type: "completed" } };

/** One item as the tests compare it. */
interface SeenItem { id: string; title: string; description: string; body?: string; status: string; priority: number; tags: string[] }

/** Start a Linear with the given issues and a tracker beside it. The next create does not answer (`lose`), creates nothing (`refuse`) or runs `during` before its answer. */
export async function rememberingLinear(t: TestContext, issues: LinearIssue[]) {
  const next: { lose?: boolean; refuse?: boolean; team?: string; during?: () => void } = {};
  /** Answer one request from the kept issues. */
  const answer = (query: string, { id, input }: { id: string; input: Record<string, string> }): object | undefined => {
    const known = issues.find((row) => row.id === (id ?? input?.id));
    const fields = { title: input?.title, ...(input?.description === undefined ? {} : { description: input.description }), ...(input?.stateId ? { state: STATES[input.stateId] } : {}) };
    if (query.includes("issueCreate")) {
      if (known) return { errors: [{ message: "Entity Issue with this id already exists" }] };
      next.during?.();
      if (next.refuse) return { data: { issueCreate: { success: false } } };
      const created = issue(`ENG-${issues.length + 1}`, { id: input.id, state: STATES.todo, labels: { nodes: [] }, ...fields });
      issues.push(created);
      return next.lose ? undefined : { data: { issueCreate: { success: true, issue: created } } };
    }
    if (query.includes("issueUpdate")) return { data: { issueUpdate: { success: true, issue: Object.assign(known!, fields) } } };
    if (query.includes("issue(id:")) return { data: { issue: known ? { ...known, team: { id: next.team ?? "team" } } : null } };
    const states = { nodes: Object.entries(STATES).map(([state, { name }]) => ({ id: state, name })) };
    return { data: { teams: { nodes: [{ id: "team", states, labels: { nodes: [] }, cycles: { nodes: [] } }] } } };
  };
  const server = http.createServer((req, res) => onBody(req, (raw) => {
    const { query, variables } = JSON.parse(raw) as { query: string; variables: { key: string; id: string; input: Record<string, string> } };
    if (query.includes("query LinearSchema")) return res.end(defaultSchemaResponse(variables.key));
    if (query.includes("issues(")) return res.end(issuesPage(issues));
    const body = answer(query, variables);
    if (body) return res.end(JSON.stringify(body));
    next.lose = false;
    return res.destroy();
  }));
  await listen(server);
  const root = managedWorkspace(t, "pm-linear-remember-", { close: () => closeServer(server) });
  const dispatch = workspaceDispatch(await getHarness(), root);
  /** Run a command of the package against this Linear. */
  const linked = async <T>(run: () => Promise<{ result?: unknown }>) => {
    let result: unknown;
    await withLinearEnv(`http://127.0.0.1:${getPort(server)}`, async () => { ({ result } = await run()); });
    return result as T;
  };
  /** Run pm in the tracker and read its answer. */
  const pm = (...args: string[]) => {
    const { status, stdout, stderr } = spawnFixturePm(["--path", root, ...args, "--json"]);
    assert.equal(status, 0, stderr);
    return JSON.parse(stdout);
  };
  return {
    root, issues, next, pm,
    push: (options: Record<string, unknown> = {}) => linked<{ created: number; updated: number; skipped: number; exportConflicts?: Array<{ pmId: string }> }>(() => dispatch.exporter({ push: true, team: "ENG", ...options }, true)),
    sync: (options: Record<string, unknown> = {}) => linked<unknown>(() => dispatch.command("linear sync", { team: "ENG", ...options }, true)),
    /** Every item with its own words, oldest first. */
    items: (): SeenItem[] => pm("list-all").items.map(({ id }: { id: string }) => pm("get", id, "--full")).map(({ item, body }: { item: SeenItem; body?: string }) => ({ ...item, body: body ?? item.body }))
      .sort((a: SeenItem, b: SeenItem) => a.title.localeCompare(b.title)),
    titles: () => issues.map(({ title }) => title),
  };
}
