/** A Linear that keeps its issues between requests, for exports and syncs that follow each other. */
import assert from "node:assert/strict";
import http from "node:http";
import type { TestContext } from "node:test";
import type { LinearIssue } from "../../index.ts";
import { assertAcceptedQuery } from "./query-complexity.ts";
import { spawnFixturePm } from "./cli-fixture.ts";
import { closeServer, defaultSchemaResponse, getPort, issue, issuesPage, listen, makeHarnessGetter, managedWorkspace, onBody, withLinearEnv, workspaceDispatch } from "./linear-fixtures.ts";

const getHarness = makeHarnessGetter();
const STATES: Record<string, LinearIssue["state"]> = { todo: { name: "Todo", type: "unstarted" }, doing: { name: "In Progress", type: "started" }, done: { name: "Done", type: "completed" } };

/** The labels that every team of this Linear has. */
const LABELS = ["Bug", "Speed"];

/** The team of an issue, whose states and labels have ids of their own. */
const teamKey = ({ identifier }: LinearIssue) => identifier.split("-")[0]!;

/** One item as the tests compare it. */
interface SeenItem { id: string; title: string; description: string; body?: string; status: string; priority: number; tags: string[] }

/** Start a Linear with the given issues and a tracker beside it. The next create does not answer (`lose`), creates nothing (`refuse`) or runs `during` before its answer; linked issues can be `unreadable`. */
export async function rememberingLinear(t: TestContext, issues: LinearIssue[]) {
  const sent: string[] = [];
  const next: { lose?: boolean; refuse?: boolean; team?: string; unreadable?: object; moreLabels?: boolean; during?: () => void } = {};
  /** Answer one request from the kept issues. */
  const answer = (query: string, { id, ids, key, input }: { id: string; ids?: string[]; key: string; input: Record<string, string> & { labelIds?: string[]; addedLabelIds?: string[] } }): object | undefined => {
    if (ids && next.unreadable) return next.unreadable;
    if (ids) return { data: { issues: { nodes: issues.filter((row) => ids.includes(row.id)).map((row) => ({ ...row, team: { key: teamKey(row) }, labels: { nodes: row.labels.nodes.map(({ name }) => ({ id: `${teamKey(row)}-${name.toLowerCase()}`, name })), pageInfo: { hasNextPage: next.moreLabels ?? false } } })) } } };
    const known = issues.find((row) => row.id === (id ?? input?.id));
    if (input) sent.push(Object.keys(input).filter((field) => input[field] !== undefined).sort().join(" "));
    const { stateId, labelIds, addedLabelIds, teamId: _team, ...values } = input ?? {};
    /** An id is valid in its own team only. */
    const named = (value: string) => { assert.equal(value.split("-")[0], known ? teamKey(known) : "ENG"); return value.slice(value.indexOf("-") + 1); };
    const labelled = (label: string) => ({ name: LABELS.find((name) => name.toLowerCase() === named(label))! });
    const fields = { ...values, ...(stateId ? { state: STATES[named(stateId)] } : {}), ...(labelIds ? { labels: { nodes: labelIds.map(labelled) } } : {}), ...(addedLabelIds ? { labels: { nodes: [...known!.labels.nodes, ...addedLabelIds.map(labelled)] } } : {}) };
    if (query.includes("issueCreate")) {
      if (known) return { errors: [{ message: "Entity Issue with this id already exists" }] };
      next.during?.();
      if (next.refuse) return { data: { issueCreate: { success: false } } };
      const created = issue(`ENG-${issues.length + 1}`, { id: input.id, state: STATES.todo, labels: { nodes: [] }, ...fields });
      issues.push(created);
      return next.lose ? undefined : { data: { issueCreate: { success: true, issue: created } } };
    }
    if (query.includes("issueUpdate")) return { data: { issueUpdate: { success: true, issue: Object.assign(known!, fields) } } };
    if (query.includes("issue(id:")) return { data: { issue: known ? { updatedAt: "2026-01-01T00:00:00.000Z", ...known, labels: { ...known.labels, pageInfo: { hasNextPage: false } }, team: { id: next.team ?? "team", key: teamKey(known), issueEstimationType: "notUsed", issueEstimationAllowZero: false, issueEstimationExtended: false } } : null } };
    const states = { nodes: Object.entries(STATES).map(([state, { name }]) => ({ id: `${key}-${state}`, name })) };
    return { data: { teams: { nodes: [{ id: "team", states, labels: { nodes: LABELS.map((name) => ({ id: `${key}-${name.toLowerCase()}`, name })) }, cycles: { nodes: [] } }] } } };
  };
  const server = http.createServer((req, res) => onBody(req, (raw) => {
    const { query, variables } = JSON.parse(raw) as { query: string; variables: { key: string; id: string; ids?: string[]; input: Record<string, string> } };
    assertAcceptedQuery(query, variables);
    if (query.includes("query LinearSchema")) return res.end(defaultSchemaResponse(variables.key));
    if (query.includes("issues(") && !variables.ids) return res.end(issuesPage(issues.filter((row) => teamKey(row) === "ENG")));
    const body = answer(query, variables);
    if (body) return res.end(JSON.stringify(body));
    next.lose = false;
    return res.destroy();
  }));
  await listen(server);
  const root = managedWorkspace(t, "pm-linear-remember-", { close: () => closeServer(server) });
  const dispatch = workspaceDispatch(await getHarness(), root);
  /** Run anything against this Linear. */
  const connected = async <T>(run: () => Promise<T>): Promise<T> => {
    let result: T;
    await withLinearEnv(`http://127.0.0.1:${getPort(server)}`, async () => { result = await run(); });
    return result!;
  };
  /** Run a command of the package against this Linear. */
  const linked = async <T>(run: () => Promise<{ result?: unknown }>) => (await connected(run)).result as T;
  /** Run pm in the tracker and read its answer. */
  const pm = (...args: string[]) => {
    const { status, stdout, stderr } = spawnFixturePm(["--path", root, ...args, "--json"]);
    assert.equal(status, 0, stderr);
    return JSON.parse(stdout);
  };
  return {
    root, issues, sent, next, pm, connected,
    push: (options: Record<string, unknown> = {}) => linked<{ created: number; updated: number; unchanged: number; skipped: number; exportConflicts?: Array<{ pmId: string }> }>(() => dispatch.exporter({ push: true, team: "ENG", ...options }, true)),
    sync: (options: Record<string, unknown> = {}) => linked<unknown>(() => dispatch.command("linear sync", { team: "ENG", ...options }, true)),
    /** Every item with its own words, oldest first. */
    items: (): SeenItem[] => pm("list-all").items.map(({ id }: { id: string }) => pm("get", id, "--full")).map(({ item, body }: { item: SeenItem; body?: string }) => ({ ...item, body: body ?? item.body }))
      .sort((a: SeenItem, b: SeenItem) => a.title.localeCompare(b.title)),
    titles: () => issues.map(({ title }) => title),
  };
}
