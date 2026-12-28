/** Shared loopback provider, real workspace and extension-dispatch test helpers. */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { removeCliFixture, spawnFixturePm } from "./cli-fixture.ts";
import { mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PmClient, getHistoryPath, locateItem, readLocatedItem, readSettings } from "@unbrained/pm-cli/sdk";
import { createExtensionTestHarness, type ExtensionTestHarness } from "@unbrained/pm-cli/sdk/testing";
import extension, { CommandError, buildItemPlan, type LinearIssue } from "../../index.ts";

export const completePage = { hasNextPage: false, endCursor: null };

/** Start a real pm workspace under a suite-specific temporary prefix. */
export function freshWorkspace(prefix: string): string {
  const root = mkdtempSync(join(tmpdir(), prefix));
  const init = spawnFixturePm(["--path", root, "init", "test"]);
  assert.strictEqual(init.status, 0, `pm init failed: ${init.error?.message ?? init.stderr}`);
  return root;
}

/** Count items via the actual pm executable. */
export function itemCount(root: string): number {
  const args = ["--path", root, "list-all", "--json", "--full", "--limit", "100"];
  const result = spawnFixturePm(args);
  assert.strictEqual(result.status, 0, `pm list-all failed: ${result.stderr}`);
  const parsed = JSON.parse(result.stdout) as { items?: unknown[] };
  return parsed.items?.length ?? 0;
}

/** Make a default provider issue while allowing each case to override its fields. */
export function issue(identifier: string, overrides: Partial<LinearIssue> = {}): LinearIssue {
  return {
    id: `uuid-${identifier.toLowerCase()}`, identifier, title: `Title ${identifier}`, description: `Body ${identifier}`,
    priority: 2, estimate: null, state: { name: "In Progress", type: "started" }, labels: { nodes: [{ name: "bug" }] },
    assignee: null, dueDate: null, cycle: null, project: null, customer: null,
    url: `https://linear.app/issue/${identifier}`, ...overrides,
  };
}

/** Encode a provider issue page, complete unless the case asks to paginate. */
export function issuesPage(nodes: LinearIssue[], opts: { hasNext?: boolean; endCursor?: string } = {}): string {
  const pageInfo = { hasNextPage: opts.hasNext ?? false, endCursor: opts.endCursor ?? null };
  return JSON.stringify({ data: { issues: { nodes, pageInfo } } });
}

/** Answer the read before an update with older values for every issue asked for; undefined when the request asks for something else. */
export function olderIssues(variables: unknown): string | undefined {
  const { ids } = (variables ?? {}) as { ids?: string[] };
  const nodes = ids?.map((id) => ({ id, title: "Before", description: null, priority: 0, state: { name: "Todo", type: "unstarted" }, team: { key: "ENG" }, labels: { nodes: [] } }));
  return nodes && JSON.stringify({ data: { issues: { nodes } } });
}

/** Supply the complete default schema for cases that exercise transport or dispatch. */
export function defaultSchemaResponse(key: unknown): string {
  const node = {
    id: "team", key, cyclesEnabled: false, triageEnabled: false, issueEstimationType: "notUsed", defaultIssueState: null,
    states: { nodes: [{ id: "todo", name: "Todo", type: "unstarted" }], pageInfo: completePage },
  };
  return JSON.stringify({ data: { teams: { nodes: [node] }, issueLabels: { nodes: [], pageInfo: completePage } } });
}

/** Bind to loopback and resolve only after the ephemeral port is available. */
export async function listen(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
}

/** Read the port chosen by the OS, refusing an unbound or non-IP endpoint. */
export function getPort(server: Server): number {
  const address = server.address();
  assert.ok(address && typeof address !== "string", "Linear fixture must listen on an IP port");
  return address.port;
}

/** Close a loopback provider once its requests have finished. */
export function closeServer(server: Server): Promise<void> {
  return new Promise((resolve) => { server.close(() => resolve()); });
}

/** Dispatch a provider request after all of its text chunks arrive. */
export function onBody(req: IncomingMessage, consume: (body: string) => unknown, decode: "text" | "buffer" = "text"): void {
  if (decode === "buffer") {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => { consume(Buffer.concat(chunks).toString("utf8")); });
    return;
  }
  let raw = "";
  req.on("data", (chunk: Buffer) => { raw += chunk.toString(); });
  req.on("end", () => { consume(raw); });
}

/** Set fixture environment variables and return a callback restoring their prior values. */
export function setFixtureEnv(vars: Record<string, string | undefined>): () => void {
  const saved = new Map<string, string | undefined>();
  for (const [key, value] of Object.entries(vars)) {
    saved.set(key, process.env[key]);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return () => {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

/** Run one case with scoped environment changes. */
export function withEnv(vars: Record<string, string | undefined>, fn: () => Promise<void>): Promise<void> {
  const restore = setFixtureEnv(vars);
  return fn().finally(restore);
}

/** Activate the real host dispatch harness once per suite on first use. */
export function makeHarnessGetter(): () => Promise<ExtensionTestHarness> {
  let pending: Promise<ExtensionTestHarness> | undefined;
  return () => pending ??= createExtensionTestHarness(extension, {
    name: "pm-linear", capabilities: ["commands", "schema", "importers", "preflight"],
  }).then((harness) => {
    assert.deepEqual(harness.activation.failed, [], "activation must not fail");
    return harness;
  });
}

/** Set the synthetic credential and provider together for a loopback case. */
export function withLinearEnv(
  url: string,
  fn: () => Promise<void>,
  extra: Record<string, string | undefined> = {},
): Promise<void> {
  return withEnv({ LINEAR_API_KEY: "lin_test", LINEAR_API_BASE_URL: url, ...extra }, fn);
}

/** Register a real pm workspace and its provider for cleanup after assertions. */
export function managedWorkspace(
  t: { after(cleanup: () => void | Promise<void>): void },
  prefix: string,
  server?: { close(): Promise<void> },
): string {
  const root = freshWorkspace(prefix);
  t.after(async () => {
    try { await server?.close(); }
    finally { await removeCliFixture(root); }
  });
  return root;
}

/** Seed a real tracker with one CLI-created item. */
export function createWorkspaceItem(root: string, title: string, fields: string[]): void {
  const result = spawnFixturePm(["--path", root, "create", "--title", title, ...fields]);
  assert.strictEqual(result.status, 0, `pm create failed: ${result.stderr}`);
}

/** Bind the real test harness to a workspace so route cases only supply options. */
export function workspaceDispatch(harness: ExtensionTestHarness, pmRoot: string) {
  /** Match the host's default mode when a case does not specify a format. */
  const mode = (json?: boolean) => json === undefined ? {} : { global: { json } };
  return {
    command: (command: string, options: Record<string, unknown>, json?: boolean) =>
      harness.runCommand({ command, options, pmRoot, ...mode(json) }),
    importer: (importer: string, options: Record<string, unknown>, json?: boolean) =>
      harness.runImporter({ importer, options, pmRoot, ...mode(json) }),
    exporter: (options: Record<string, unknown>, json?: boolean) =>
      harness.runExporter({ exporter: "linear", options, pmRoot, ...mode(json) }),
  };
}

/** Prepare an extension-free SDK tracker before a case installs its environment. */
export async function plainTracker(prefix: string, name: string) {
  const root = await mkdtemp(join(tmpdir(), prefix));
  const pm = new PmClient({ cwd: root, pmRoot: root, noExtensions: true, author: "fixture" });
  await pm.init(name);
  return { root, pm };
}

/** Keep git and global executables out of a plain SDK tracker's test environment. */
export function isolatedTrackerEnv(root: string) {
  return { PATH: root, GIT_CEILING_DIRECTORIES: tmpdir() };
}

/** Bind the fixture's provider and restore its scoped environment before closing it. */
export async function attachFixtureProvider(
  t: { after(cleanup: () => void | Promise<void>): void },
  server: Server,
  vars: Record<string, string | undefined> = {},
  cleanup?: () => Promise<void>,
): Promise<void> {
  const restore = setFixtureEnv({ ...await fixtureNetwork(server), ...vars });
  t.after(async () => {
    restore();
    try { await closeServer(server); }
    finally { await cleanup?.(); }
  });
}

/** Return the standalone harness environment for an ephemeral synthetic provider. */
export async function fixtureNetwork(server: Server) {
  await listen(server);
  return { LINEAR_API_KEY: "synthetic-key", LINEAR_API_BASE_URL: `http://127.0.0.1:${getPort(server)}/graphql` };
}

/** Parse the query text for a fixture that must never receive a mutation. */
export function readOnlyQuery(raw: string): string {
  const { query } = JSON.parse(raw) as { query: string };
  assert.ok(!query.trimStart().startsWith("mutation"));
  return query;
}

/** Write a JSON provider response and discard the socket once it is sent. */
export function respondJson(res: ServerResponse, body: unknown): void {
  res.writeHead(200, { "Content-Type": "application/json", Connection: "close" });
  res.end(JSON.stringify(body));
}

/** Read one identifier/cursor query and record it, leaving the response to the suite. */
export function onCursorQuery(
  req: IncomingMessage,
  res: ServerResponse,
  requests: Array<{ query: string; variables: { id: string; after: string | null } }>,
  status: number,
  respond: (request: (typeof requests)[number]) => Promise<string>,
): void {
  onBody(req, async (raw) => {
    const request = JSON.parse(raw) as (typeof requests)[number];
    requests.push(request);
    res.writeHead(status, { "Content-Type": "application/json", Connection: "close" });
    res.end(await respond(request));
  });
}

/** Build the schema response for a fixture's current states and labels. */
export function schemaPage<T extends { id: string; key: string }>(
  team: T, states: Array<{ id: string; name: string; type: string }>,
  labels: Array<{ id: string; name: string }> = [],
) {
  return {
    teams: { nodes: [{
      ...team, cyclesEnabled: false, triageEnabled: false, defaultIssueState: null,
      states: { nodes: states, pageInfo: completePage },
    }] },
    issueLabels: { nodes: labels, pageInfo: completePage },
  };
}

/** Strip scale metadata when the test client did not select it in GraphQL. */
export function selectIssue<T extends LinearIssue>(issue: T, query: string): T {
  const selected = { ...issue };
  if (!/\bteam\s*\{/.test(query)) delete selected.team;
  return selected;
}

/** Read the persisted document through the native SDK and its workspace schema. */
export async function readNativeDocument(root: string, id: string) {
  const located = await locateItem(root, id);
  assert.ok(located);
  return (await readLocatedItem(located, { schema: (await readSettings(root)).schema })).document;
}

/** Match a hosted command rejection without losing its error type. */
export function commandError(message: RegExp): (error: unknown) => true {
  return (error) => {
    assert.ok(error instanceof CommandError);
    assert.match(error.message, message);
    return true;
  };
}

/** Assert selected result fields without implying that the full wire receipt is fixed. */
export function assertReceiptFields(result: unknown, fields: Record<string, unknown>): void {
  assert.ok(result && typeof result === "object");
  for (const [key, value] of Object.entries(fields)) {
    assert.deepEqual((result as Record<string, unknown>)[key], value, key);
  }
}

/** Prepare an owned plain tracker, optionally hiding host executables. */
export async function plainTrackerFixture(
  t: { after(cleanup: () => void | Promise<void>): void }, prefix: string, name: string, hideGit = false,
) {
  const tracker = await plainTracker(prefix, name);
  const restore = hideGit ? setFixtureEnv(isolatedTrackerEnv(tracker.root)) : undefined;
  t.after(async () => { restore?.(); await rm(tracker.root, { recursive: true, force: true }); });
  return tracker;
}

/** Activate the real host with the capabilities shared by import and ownership tests. */
export function activateLinearHarness() {
  return createExtensionTestHarness(extension, {
    name: "pm-linear", capabilities: ["commands", "schema", "importers", "preflight"],
  });
}

/** Expose only node and the pinned pm binary in a test-owned PATH directory. */
export async function exposeFixturePm(t: { after(cleanup: () => Promise<void>): void }, prefix: string): Promise<void> {
  const bin = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(bin, { recursive: true, force: true }));
  await symlink(process.execPath, join(bin, "node"));
  await symlink(join(import.meta.dirname, "../../node_modules/.bin/pm"), join(bin, "pm"));
  process.env.PATH = bin;
}

/** Lookup a complete-read row by its source identity rather than derived ID spelling. */
export function findImported<T extends { description?: string }>(rows: T[], id: string): T {
  const item = rows.find((row) => row.description?.includes(`linear_id=${id} `));
  assert.ok(item, `missing imported source identity ${id}`);
  return item;
}

/** Serve read-only JSON responses against the same Loopback HTTP boundary. */
export function readOnlyServer(respond: (query: string) => unknown): Server {
  return createServer((req, res) => onBody(req, (raw) => respondJson(res, respond(readOnlyQuery(raw)))));
}

/** Provide an issue's current states and labels with their synthesized fixture IDs. */
export function issueSchema(key: string, issue: LinearIssue) {
  const states = [{ id: "state", ...issue.state }];
  const labels = issue.labels.nodes.map(({ name }, index) => ({ id: `label-${index}`, name }));
  return schemaPage({ id: "team", key, issueEstimationType: "notUsed" }, states, labels);
}

/** Set up a recorded cursor provider so suites vary only their response. */
export function cursorProvider(status: () => number, respond: Parameters<typeof onCursorQuery>[4]) {
  const requests: Parameters<typeof onCursorQuery>[2] = [];
  const server = createServer((req, res) => onCursorQuery(req, res, requests, status(), respond));
  return { requests, server };
}

/** Assert credential diagnostics without conflating absent and malformed viewers. */
export async function validateViewer(harness: ExtensionTestHarness, root: string, expected: RegExp): Promise<void> {
  const result = await workspaceDispatch(harness, root).command("linear validate", { checkNetwork: true }, true);
  const diag = result.result as { networkOk: boolean; networkError: string };
  assert.equal(diag.networkOk, false);
  assert.match(diag.networkError, expected);
}

/** Seed an import mirror fixture and capture the item and native history bytes. */
export async function seedMirror(root: string, pm: PmClient, source: LinearIssue) {
  const plan = buildItemPlan(source, {});
  const native = await pm.create({ ...plan, tags: JSON.stringify(plan.tags), unset: ["parent", "goal", "objective", "sprint", "release"] });
  const id = native.item.id;
  const located = await locateItem(root, id);
  assert.ok(located);
  return { id, located, before: await readFile(located.itemPath), history: await readFile(getHistoryPath(root, id)) };
}

/** Start mirror admission cases with a predictable, already-linked provider source. */
export function mirrorSource(id: string, identifier: string, description: string): LinearIssue {
  return { id, identifier, title: "Before", description, priority: 2, dueDate: null,
    state: { name: "Queue", type: "unstarted" }, labels: { nodes: [] } };
}
