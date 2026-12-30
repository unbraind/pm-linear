/**
 * Behavioural tests for the Linear network client and the command/importer/
 * exporter paths that reach it.
 *
 * The Linear GraphQL client (`linearRequest`/`linearRequestOnce`), the
 * paginating fetch (`fetchAllLinearIssues`), the push-time team resolver
 * (`resolveTeamContext`), and the preflight reachability probe all speak to
 * `api.linear.app` over HTTPS. Rather than monkey-patching `fetch` or `https`,
 * these tests point the client at a real local `node:http` server on
 * 127.0.0.1 that speaks the same GraphQL-over-JSON wire format, injected
 * through the package's `LINEAR_API_BASE_URL` endpoint override. The server is
 * programmable per test so each wire-level outcome (200 success, 429 retry,
 * 401 auth, 5xx exhaustion, GraphQL errors, pagination, malformed body, parse
 * failure, timeout) is reproduced from the real request/response cycle.
 *
 * The command handlers are driven through pm's real dispatch engine
 * (`createExtensionTestHarness` -> `runCommand`/`runImporter`/`runExporter`/
 * `runPreflightOverride`), not a hand-rolled api double, against a real `pm`
 * workspace created under `mkdtempSync(join(tmpdir(), "pm-linear-"))`.
 */

import assert from "node:assert/strict";
import { assertNoCliTelemetry, spawnFixturePm } from "./support/cli-fixture.ts";
import dns from "node:dns";
import { once } from "node:events";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { assertReceiptFields, commandError, onBody, createWorkspaceItem, managedWorkspace, withLinearEnv, workspaceDispatch, makeHarnessGetter, freshWorkspace, itemCount, issue, issuesPage, withEnv, defaultSchemaResponse, listen, closeServer, getPort,
  olderIssues,
} from "./support/linear-fixtures.ts";


import { installLinearCli } from "./support/installed-cli.ts";

import type { PreflightOverrideContext } from "@unbrained/pm-cli/sdk/authoring";

import { CommandError, resolveLinearEndpoint, resolveRequestTimeoutMs, LinearSchemaRefusal, syncLinearIssues, type SyncOptions } from "../index.ts";


/**
 * A programmable Linear GraphQL response.
 *
 * `body` is sent verbatim (already JSON stringified by the caller); `status`
 * defaults to 200; `headers` carries `retry-after` for retry tests. The
 * `hang` sentinel tells the server to accept the connection but never respond,
 * so the client's per-request timeout fires.
 */
interface LinearResponseSpec {
  status?: number;
  headers?: Record<string, string | string[]>;
  body?: string;
  hang?: boolean;
  /** Drop the connection after the first bytes of the body. */
  cut?: boolean;
}

/**
 * A responder inspects the parsed GraphQL request body and the per-server
 * request counter, returning the response spec to emit. The counter lets a
 * responder vary its answer across retries (e.g. 429 once then 200).
 */
type LinearResponder = (
  requestBody: { query?: string; variables?: Record<string, unknown> },
  requestIndex: number,
) => LinearResponseSpec;

/**
 * A real local Linear-shaped HTTP server bound to 127.0.0.1.
 *
 * Captures every request body it receives so a test can assert on the exact
 * GraphQL query/variables the client sent, and exposes the chosen port so the
 * client can be pointed at it via `LINEAR_API_BASE_URL`.
 */
interface LinearTestServer {
  readonly url: string;
  readonly received: Array<{ query?: string; variables?: Record<string, unknown> }>;
  close(): Promise<void>;
}

/**
 * Start a local Linear-shaped server with a programmable responder.
 *
 * @param respond - The per-request responder.
 * @returns The running server handle plus its URL and received-request log.
 */
async function startLinearServer(respond: LinearResponder): Promise<LinearTestServer> {
  const log: Array<{ query?: string; variables?: Record<string, unknown> }> = [];
  let counter = 0;
  const server = http.createServer((req, res) => {
    onBody(req, (raw) => {
      let parsed: { query?: string; variables?: Record<string, unknown> } = {};
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = {};
      }
      // Existing network cases isolate issue/push transport behavior. Supply a
      // complete metadata endpoint; schema failure/drift has its own wire suite.
      if (parsed.query?.includes("query LinearSchema")) {
        res.setHeader("Connection", "close");
        res.end(defaultSchemaResponse(parsed.variables?.key));
        return;
      }
      log.push(parsed);
      const spec = respond(parsed, counter++);
      if (spec.hang) {
        // Accept the connection but never respond; the client timeout fires.
        return;
      }
      // Each request is a short-lived real test transaction. Closing the
      // response connection prevents stale keep-alive sockets from surviving
      // into the next server-backed test and being reset during teardown.
      res.setHeader("Connection", "close");
      if (spec.cut) {
        res.writeHead(spec.status ?? 200, { ...spec.headers, "Content-Length": 99 });
        res.write("{", () => setTimeout(() => res.destroy(), 20));
        return;
      }
      res.writeHead(spec.status ?? 200, spec.headers);
      res.end(spec.body ?? "");
    }, "buffer");
  });
  server.keepAliveTimeout = 1;
  server.headersTimeout = 1_000;
  await listen(server);
  const port = getPort(server);
  return {
    url: "http://127.0.0.1:" + port,
    received: log,
    close: () => closeServer(server),
  };
}

const defaultSync = { team: "ENG", limit: 100 };

/** Read the test team from the real loopback provider into the specified tracker. */
async function syncNetwork(pmRoot: string, url: string, options: Partial<SyncOptions> = {}) {
  const operation = () => syncLinearIssues({ ...defaultSync, ...options }, pmRoot);
  const scope = { LINEAR_API_KEY: "lin_test", LINEAR_API_BASE_URL: url };
  let result: Awaited<ReturnType<typeof operation>> | undefined;
  await withEnv(scope, async () => { result = await operation(); });
  assert.ok(result);
  return result;
}

/** Assert that a loopback error retains its command error and diagnostic. */
async function assertSyncRejects(
  pmRoot: string, url: string, message: RegExp, extra: Record<string, string> = {},
): Promise<void> {
  await withLinearEnv(url, async () => {
    await assert.rejects(() => syncLinearIssues(defaultSync, pmRoot), commandError(message));
  }, extra);
}

/** Set up an owned workspace and bind the actual extension dispatch to it. */
async function networkWorkspace(t: TestContext, server?: LinearTestServer) {
  const root = managedWorkspace(t, "pm-linear-net-", server);
  return { root, dispatch: workspaceDispatch(await getHarness(), root) };
}

/** Repeat an unchanged provider read and verify there is no duplicate native update. */
async function assertStableReplay(root: string) {
  const replay = await syncLinearIssues(defaultSync, root);
  assert.equal(replay.updated, 0);
  assert.equal(replay.importResults?.[0].action, "unchanged");
}

/** Build a minimal valid preflight override context for a `linear sync` run. */
function preflightCtx(
  root: string,
  options: Record<string, unknown>,
): PreflightOverrideContext {
  return {
    command: "linear sync",
    args: [],
    options,
    global: {},
    pm_root: root,
    decision: {
      enforce_item_format_gate: false,
      run_preflight_item_format_sync: false,
      run_extension_migrations: false,
      enforce_mandatory_migration_gate: false,
    },
  };
}

// ---------------------------------------------------------------------------
// fetchAllLinearIssues + linearRequest: success, pagination, GraphQL errors
// ---------------------------------------------------------------------------

test("syncLinearIssues fetches issues through the real HTTP client and writes pm items", async (t) => {
  const server = await startLinearServer(() => ({
    body: issuesPage([issue("ENG-1"), issue("ENG-2")]),
  }));
  const root = managedWorkspace(t, "pm-linear-net-", server);
  const result = await syncNetwork(root, server.url);
  assert.equal(result.synced, 2);
  assert.equal(result.created, 2);
  assert.equal(result.updated, 0);
  assert.equal(result.team, "ENG");

  assert.equal(itemCount(root), 2, "two pm items written for two Linear issues");
  assert.equal(server.received[0]?.variables?.team, "ENG");
});

test("fetchAllLinearIssues follows GraphQL cursor pagination up to the limit", async (t) => {
  let pages = 0;
  const server = await startLinearServer((_body, i) => {
    pages = i + 1;
    if (i === 0) {
      return { body: issuesPage([issue("ENG-10"), issue("ENG-11")], { hasNext: true, endCursor: "cursor-1" }) };
    }
    return { body: issuesPage([issue("ENG-12")]) };
  });
  const root = managedWorkspace(t, "pm-linear-net-", server);
  const result = await syncNetwork(root, server.url);
  assert.equal(result.synced, 3, "all three paged issues imported");

  assert.equal(pages, 2, "exactly two pages fetched");
  assert.equal(server.received[1]?.variables?.after, "cursor-1");
  assert.deepEqual(server.received.map(({ variables }) => variables?.first), [20, 20], "no request asks for more than Linear accepts");
});

test("fetchAllLinearIssues stops when a page has no nodes (empty result)", async (t) => {
  const server = await startLinearServer(() => ({ body: issuesPage([]) }));
  const root = managedWorkspace(t, "pm-linear-net-", server);
  const result = await syncNetwork(root, server.url);
  assert.equal(result.synced, 0, "no issues -> zero sync");
  assert.equal(result.issues.length, 0);

  assert.equal(itemCount(root), 0);
});

test("a response without an issues connection is treated as an empty page", async (t) => {
  const server = await startLinearServer(() => ({ body: JSON.stringify({ data: {} }) }));
  const root = managedWorkspace(t, "pm-linear-net-", server);
  const result = await syncNetwork(root, server.url);
  assert.equal(result.synced, 0);

});

test("fetchAllLinearIssues surfaces a GraphQL errors envelope as a CommandError", async (t) => {
  const server = await startLinearServer(() => ({
    body: JSON.stringify({ errors: [{ message: "rate limited by upstream" }] }),
  }));
  const root = managedWorkspace(t, "pm-linear-net-", server);
  await withLinearEnv(server.url, async () => {
    await assert.rejects(syncLinearIssues(defaultSync, root), (error: unknown) => {
      assert.ok(error instanceof CommandError);
      assert.match(error.message, /Linear API error: issue list rejected/);
      assert.doesNotMatch(error.message, /rate limited by upstream/);
      return true;
    });
  });
});

// ---------------------------------------------------------------------------
// linearRequest retry loop: 429 + Retry-After, 5xx exhaustion, auth, parse
// ---------------------------------------------------------------------------

for (const [title, retryAfter] of [
  ["a 429 with Retry-After: 0 is retried once and then succeeds", "0"],
  ["a 429 with an array-valued Retry-After header is retried", ["0"]],
  ["a 429 with an HTTP-date Retry-After in the past yields a zero delay and succeeds", new Date(0).toUTCString()],
  ["a 429 with a gibberish Retry-After falls back to exponential backoff and succeeds", "not-a-number-or-date"],
  ["a 429 with no Retry-After header falls back to exponential backoff and succeeds", undefined],
] satisfies Array<[string, string | string[] | undefined]>) {
  test(title, async (t) => {
    const headers = retryAfter === undefined ? undefined : { "retry-after": retryAfter };
    const server = await startLinearServer((_body, index) => index === 0
      ? { status: 429, headers, body: "{}" }
      : { body: issuesPage([issue("ENG-1")]) });
    const root = managedWorkspace(t, "pm-linear-net-", server);
    const result = await syncNetwork(root, server.url);
    assert.equal(result.synced, 1, "retried request succeeded");
    assert.equal(server.received.length, 2, "exactly one retry before success");
  });
}

test("a persistent 503 exhausts retries and reports HTTP 503", async (t) => {
  const server = await startLinearServer(() => ({
    status: 503,
    headers: { "retry-after": "0" },
    body: "{}",
  }));
  const root = managedWorkspace(t, "pm-linear-net-", server);
  await assertSyncRejects(root, server.url, /Linear API unavailable after 5 attempts \(HTTP 503\)/);
});

test("a per-request timeout is retried as a timeout and eventually exhausted", async (t) => {
  const server = await startLinearServer(() => ({ hang: true }));
  const root = managedWorkspace(t, "pm-linear-net-", server);
  await assertSyncRejects(root, server.url, /Linear API unavailable after 5 attempts \(HTTP timeout\)/, { LINEAR_REQUEST_TIMEOUT_MS: "40" });
});

test("a read whose response is dropped is sent again", { timeout: 60_000 }, async (t) => {
  const server = await startLinearServer((_body, index) => index === 0 ? { cut: true } : { body: issuesPage([issue("ENG-1")]) });
  const root = managedWorkspace(t, "pm-linear-net-", server);
  assert.equal((await syncNetwork(root, server.url)).synced, 1);
  assert.equal(server.received.length, 2);
});

/** Check that endpoint failures become typed schema diagnostics. */
function schemaUnavailable(exclude?: RegExp) {
  return (error: unknown) => {
    assert.ok(error instanceof CommandError);
    assert.ok(error instanceof LinearSchemaRefusal);
    assert.equal(error.code, "schema_unavailable");
    if (exclude) assert.doesNotMatch(error.message, exclude);
    return true;
  };
}

test("a bracketed IPv6 loopback endpoint is dialled as ::1, not resolved as a hostname", async (t) => {
  // Environment-independent (no IPv6 bind needed): a correctly normalized
  // "::1" fails at connect (ECONNREFUSED where IPv6 is enabled, EADDRNOTAVAIL
  // or ENETUNREACH where it is not), whereas a regression that handed the
  // bracketed "[::1]" to http.request fails in DNS (getaddrinfo ENOTFOUND).
  const root = managedWorkspace(t, "pm-linear-net-");
  await withEnv(
    { LINEAR_API_KEY: "lin_test", LINEAR_API_BASE_URL: "http://[::1]:1/graphql", LINEAR_REQUEST_TIMEOUT_MS: "200" },
    async () => {
      await assert.rejects(
        () => syncLinearIssues(defaultSync, root),
        schemaUnavailable(/getaddrinfo|ENOTFOUND|EAI_AGAIN/),
      );
    },
  );
});
test("HTTP endpoint validation rejects non-loopback hosts before any request", async () => {
  const server = await startLinearServer(() => ({ body: issuesPage([issue("ENG-SECURE")] ) }));
  const root = freshWorkspace("pm-linear-net-");
  const invalidEndpoints = [
    "http://127.0.0.1.evil.example.com/graphql",
    "http://169.254.169.254/graphql",
    "http://example.com/graphql",
    "not a url",
  ];
  try {
    for (const endpoint of invalidEndpoints) {
      await withEnv(
        { LINEAR_API_KEY: "lin_test", LINEAR_API_BASE_URL: endpoint },
        async () => {
          await assert.rejects(
            () => syncLinearIssues(defaultSync, root),
            schemaUnavailable(),
          );
        },
      );
    }
    assert.equal(server.received.length, 0, "rejected endpoints must not send a request");
  } finally {
    await server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("invalid timeout values use the default without breaking a real request", async () => {
  for (const timeout of ["NaN", "0", "-5"]) {
    const server = await startLinearServer(() => ({ body: issuesPage([issue("ENG-TIMEOUT")] ) }));
    const root = freshWorkspace("pm-linear-net-");
    try {
      await withEnv(
        {
          LINEAR_API_KEY: "lin_test",
          LINEAR_API_BASE_URL: server.url,
          LINEAR_REQUEST_TIMEOUT_MS: timeout,
        },
        async () => {
          const result = await syncLinearIssues(defaultSync, root);
          assert.equal(result.synced, 1);
        },
      );
      assert.equal(server.received.length, 1);
    } finally {
      await server.close();
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test("request timeouts are bounded to Node's timer range, and anything else uses the 30 s default", async () => {
  const cases: Array<[string | undefined, number]> = [
    [undefined, 30_000],
    ["1", 1],
    ["2147483647", 2_147_483_647],
    ["2147483648", 30_000],
    ["1e12", 30_000],
    ["NaN", 30_000],
    ["0", 30_000],
    ["-5", 30_000],
    ["1.5", 30_000],
  ];
  for (const [raw, expected] of cases) {
    await withEnv({ LINEAR_REQUEST_TIMEOUT_MS: raw }, async () => {
      assert.equal(resolveRequestTimeoutMs(), expected, `LINEAR_REQUEST_TIMEOUT_MS=${String(raw)}`);
    });
  }
});

test("bare HTTP and HTTPS endpoint defaults fail through the real diagnostic path", async (t) => {
  const { root, dispatch } = await networkWorkspace(t);
  for (const endpoint of ["http://127.0.0.1/graphql", "https://127.0.0.1/graphql"]) {
    await withEnv(
      { LINEAR_API_KEY: "lin_test", LINEAR_API_BASE_URL: endpoint, LINEAR_REQUEST_TIMEOUT_MS: "20" },
      async () => {
        const { result } = await dispatch.command("linear validate", { "check-network": true }, true);
        assert.equal((result as { networkChecked: boolean; networkOk: boolean }).networkChecked, true);
        assert.equal((result as { networkOk: boolean }).networkOk, false);
      },
    );
  }
});

test("the default endpoint resolves to Linear HTTPS without opening a connection", async () => {
  await withEnv({ LINEAR_API_BASE_URL: undefined }, async () => {
    assert.deepEqual(resolveLinearEndpoint(), { hostname: "api.linear.app", port: 443, path: "/graphql", useTls: true });
  });
});

test("a 401 auth failure is non-retriable and yields a USAGE CommandError", async (t) => {
  const server = await startLinearServer(() => ({ status: 401, body: "{}" }));
  const root = managedWorkspace(t, "pm-linear-net-", server);
  await withLinearEnv(server.url, async () => {
    await assert.rejects(
      () => syncLinearIssues(defaultSync, root),
      (err: unknown) => {
        assert.ok(err instanceof CommandError);
        assert.equal((err as CommandError).exitCode, 2);
        assert.match((err as Error).message, /Linear API rejected the API key \(HTTP 401\)/);
        return true;
      },
    );
  });
});

test("a 200 with a non-JSON body surfaces a parse-failure CommandError", async (t) => {
  const server = await startLinearServer(() => ({ status: 200, body: "<<not json>>" }));
  const root = managedWorkspace(t, "pm-linear-net-", server);
  await assertSyncRejects(root, server.url, /Linear request failed: Failed to parse Linear response/);
});

test("a connection refused (no server) surfaces a request-failure CommandError", async (t) => {
  const root = managedWorkspace(t, "pm-linear-net-");
  await assertSyncRejects(root, "http://127.0.0.1:1/graphql", /schema_unavailable/);
});

// ---------------------------------------------------------------------------
// syncLinearIssues legacy loop: update vs create, skip filters
// ---------------------------------------------------------------------------

test("syncLinearIssues updates an existing linked item instead of creating a duplicate", async (t) => {
  let title = "Initial title";
  const server = await startLinearServer(() => ({
    body: issuesPage([issue("ENG-1", { title })]),
  }));
  const root = managedWorkspace(t, "pm-linear-net-", server);
  await withLinearEnv(server.url, async () => {
    await syncLinearIssues(defaultSync, root);
    title = "Updated title";
    const result = await syncLinearIssues(defaultSync, root);
    assert.equal(result.created, 0, "second run updates, no new create");
    assert.equal(result.updated, 1);
    await assertStableReplay(root);
  });
  assert.equal(itemCount(root), 1, "still one item - no duplicate");
});

test("syncLinearIssues skips issues dropped by the --state backstop filter", async (t) => {
  const server = await startLinearServer(() => ({
    body: issuesPage([
      issue("ENG-1", { state: { name: "In Progress", type: "started" } }),
      issue("ENG-2", { state: { name: "Backlog", type: "unstarted" } }),
    ]),
  }));
  const root = managedWorkspace(t, "pm-linear-net-", server);
  await withLinearEnv(server.url, async () => {
    const result = await syncLinearIssues(
      { team: "ENG", limit: 100, stateFilter: "progress" },
      root,
    );
    assert.equal(result.synced, 1, "only the matching-state issue is synced");
    assert.equal(result.skipped, 1, "the non-matching issue is skipped");
  });
});

test("syncLinearIssues skips issues dropped by the --cycle backstop filter", async (t) => {
  const server = await startLinearServer(() => ({
    body: issuesPage([
      issue("ENG-1", { cycle: { name: "Sprint 7" } }),
      issue("ENG-2", { cycle: null }),
    ]),
  }));
  const root = managedWorkspace(t, "pm-linear-net-", server);
  await withLinearEnv(server.url, async () => {
    const result = await syncLinearIssues(
      { team: "ENG", limit: 100, cycleFilter: "Sprint" },
      root,
    );
    assert.equal(result.synced, 1, "only the cycle-matching issue is synced");
    assert.equal(result.skipped, 1);
  });
});

// ---------------------------------------------------------------------------
// resolveTeamContext + export push (real HTTP): create, update, cycle, errors
// ---------------------------------------------------------------------------

const getHarness = makeHarnessGetter();

/** A TEAM_QUERY response with one team, its states/labels/cycles. */
function teamResponse(): string {
  return JSON.stringify({
    data: {
      teams: {
        nodes: [
          {
            id: "team-uuid-1",
            states: { nodes: [{ id: "st-todo", name: "Todo" }, { id: "st-prog", name: "In Progress" }] },
            labels: { nodes: [{ id: "lbl-bug", name: "bug" }] },
            cycles: { nodes: [{ id: "cyc-q3", name: "Q3", number: 3 }] },
          },
        ],
      },
    },
  });
}

/** Answer what a push reads: the linked issues, the team, and after a failed create whether the issue exists, which it does not. */
function pushRead(query: string | undefined, variables?: unknown): LinearResponseSpec | undefined {
  const linked = olderIssues(variables);
  if (linked) return { body: linked };
  if (query?.includes("teams(")) return { body: teamResponse() };
  return query?.includes("issue(id:") ? { body: JSON.stringify({ data: { issue: null } }) } : undefined;
}

/** Successful mutation acknowledgements for create and update test responses. */
function mutationOk(identifier: string): string {
  return JSON.stringify({
    data: { issueUpdate: { success: true }, issueCreate: { success: true, issue: { id: `lin-${identifier}`, identifier, url: `https://linear.app/issue/${identifier}` } } },
  });
}

test("sync writes and then updates optional deadline and assignee fields", async (t) => {
  let dueDate = "2026-02-03", email = "ada@example.com";
  const server = await startLinearServer(() => ({
    body: issuesPage([
      issue("ENG-OPTIONAL", {
        dueDate,
        assignee: { email, name: "Ada" },
      }),
    ]),
  }));
  const root = managedWorkspace(t, "pm-linear-net-", server);
  await withLinearEnv(server.url, async () => {
    const first = await syncLinearIssues(defaultSync, root);
    assert.equal(first.created, 1);
    dueDate = "2026-03-04"; email = "grace@example.com";
    const second = await syncLinearIssues(defaultSync, root);
    assert.equal(second.updated, 1);
    await assertStableReplay(root);
  });
  assert.equal(itemCount(root), 1);
});

test("export --push creates fresh issues and updates linked issues through the real API", async (t) => {
  let mutationCalls = 0;
  const server = await startLinearServer(({ query, variables }) => {
    const read = pushRead(query, variables);
    if (read) return read;
    if (query?.includes("issues(")) return { body: issuesPage([issue("ENG-1")]) };
    mutationCalls++;
    return { body: mutationOk("ENG-NEW") };
  });
  const { root, dispatch } = await networkWorkspace(t, server);
  // Import one item so the export has a linked (update) target.
  await withLinearEnv(server.url, async () => {
    await syncLinearIssues(defaultSync, root);
  });
  // Add a fresh, unlinked pm item for the create path.
  createWorkspaceItem(root, "Fresh idea", ["--status", "open", "--priority", "2", "--description", "no provenance"]);

  await withLinearEnv(server.url, async () => {
    const { result } = await dispatch.exporter({ push: true, team: "ENG" });
    const r = result as { created: number; updated: number; skipped: number; pushed: boolean };
    assert.equal(r.pushed, true);
    assert.equal(r.created, 1, "one fresh item created");
    assert.equal(r.updated, 1, "one linked item updated");
    assert.equal(r.skipped, 0);
  });
  assert.ok(mutationCalls >= 2, "create + update mutations both sent");
});

/** Push one unlinked item, check the receipt and return what the command wrote to stderr. */
async function pushFreshItem(t: TestContext, server: LinearTestServer, receipt: Record<string, unknown>): Promise<string> {
  const { root, dispatch } = await networkWorkspace(t, server);
  createWorkspaceItem(root, "Fresh idea", ["--status", "open", "--priority", "2", "--description", "fresh"]);
  const errors: string[] = [];
  t.mock.method(console, "error", (text: string) => { errors.push(text); });
  await withLinearEnv(server.url, async () => {
    assertReceiptFields((await dispatch.exporter({ push: true, team: "ENG" })).result, receipt);
  }, { LINEAR_REQUEST_TIMEOUT_MS: "1000" });
  return errors.join("\n");
}

for (const [title, failure, requests, message] of [
  ["a dropped response", { cut: true }, 1, /Linear request failed: aborted\. Linear may have created the issue/],
  ["a timeout", { hang: true }, 1, /unavailable after 1 attempt \(HTTP timeout\)\. Linear may have created the issue/],
  ["a gateway error", { status: 502, body: "{}" }, 1, /unavailable after 1 attempt \(HTTP 502\)\. Linear may have created the issue/],
  ["a rate limit", { status: 429, headers: { "retry-after": "0" }, body: "{}" }, 2, undefined],
  ["a rate limit with a dropped body", { status: 429, headers: { "retry-after": "0" }, cut: true }, 2, undefined],
] satisfies Array<[string, LinearResponseSpec, number, RegExp | undefined]>) {
  test(`export --push sends an issueCreate ${requests === 1 ? "only once" : "again"} after ${title}`, { timeout: 60_000 }, async (t) => {
    let creates = 0;
    const server = await startLinearServer(({ query }) => {
      const read = pushRead(query);
      if (read) return read;
      return creates++ === 0 ? failure : { body: mutationOk("ENG-NEW") };
    });
    const errors = await pushFreshItem(t, server, { created: requests - 1, skipped: 2 - requests });
    assert.equal(creates, requests);
    if (message) assert.match(errors, message);
  });
}

for (const host of ["127.0.0.1", "localhost"]) {
  test(`export --push does not call an issueCreate uncertain when ${host} refuses the connection`, async (t) => {
    // Node reports two addresses that both refuse as one bundled error.
    const lookup = dns.lookup;
    t.mock.method(dns, "lookup", ((name: string, options: dns.LookupAllOptions, done: (error: null, found: dns.LookupAddress[]) => void) => {
      if (name !== "localhost") { Reflect.apply(lookup, dns, [name, options, done]); return; }
      process.nextTick(() => { done(null, [{ address: "::1", family: 6 }, { address: "127.0.0.1", family: 4 }]); });
    }) as typeof dns.lookup);
    const server = await startLinearServer(() => {
      process.env["LINEAR_API_BASE_URL"] = `http://${host}:1`;
      return { body: teamResponse() };
    });
    const errors = await pushFreshItem(t, server, { created: 0, skipped: 1 });
    assert.match(errors, /Failed to push item .*Linear request failed/);
    assert.doesNotMatch(errors, /may have created/);
  });
}

test("an interrupted 401 answer is still an auth failure", async (t) => {
  const server = await startLinearServer(() => ({ status: 401, cut: true }));
  const root = managedWorkspace(t, "pm-linear-net-", server);
  await assertSyncRejects(root, server.url, /rejected the API key \(HTTP 401\)/);
  assert.equal(server.received.length, 1);
});

test("an error answer whose body never ends does not keep the connection open", { timeout: 60_000 }, async (t) => {
  let closed: Promise<unknown> | undefined;
  const server = http.createServer((req, res) => {
    closed ??= once(res, "close");
    res.writeHead(401);
    const writing = setInterval(() => res.write("{"), 10);
    res.on("close", () => { clearInterval(writing); });
    req.resume();
  });
  await listen(server);
  const root = managedWorkspace(t, "pm-linear-net-");
  t.after(() => closeServer(server));
  await assertSyncRejects(root, `http://127.0.0.1:${getPort(server)}`, /access_denied/);
  await closed;
});

const partialTeam = {
  id: "team-uuid-1",
  states: { nodes: [{}, { id: "st-open", name: "Todo" }] },
  labels: { nodes: [{}, { id: "lbl-bug", name: "bug" }] },
  cycles: { nodes: [{}, { id: "cyc-q3", name: "Q3", number: 3 }] },
};

for (const [title, team, seedTitle, identifier, fields] of [
  ["tolerates partial team state, label, and cycle nodes", partialTeam, "Partial team", "ENG-PARTIAL", ["--tags", "bug"]],
  ["accepts a team response with omitted nested connections", { id: "team-sparse" }, "Sparse team", "ENG-SPARSE", []],
] as const) {
  test("export --push " + title, async (t) => {
    const server = await startLinearServer(({ query }) => ({
      body: query?.includes("teams(") ? JSON.stringify({ data: { teams: { nodes: [team] } } }) : mutationOk(identifier),
    }));
    const { root, dispatch } = await networkWorkspace(t, server);
    createWorkspaceItem(root, seedTitle, ["--status", "open", "--priority", "1", "--description", "fresh", ...fields]);
    await withLinearEnv(server.url, async () => {
      const { result } = await dispatch.exporter({ push: true, team: "ENG" });
      assertReceiptFields(result, { created: 1 });
    });
  });
}

test("export --push includes deadline fields for both create and update", async (t) => {
  let mutations = 0;
  const server = await startLinearServer(({ query, variables }) => {
    const read = pushRead(query, variables);
    if (read) return read;
    mutations++;
    return { body: mutationOk(`ENG-DUE-${mutations}`) };
  });
  const { root, dispatch } = await networkWorkspace(t, server);
  const linked = spawnFixturePm(
    [
      "--path", root, "create", "--title", "Linked due", "--status", "open", "--priority", "1",
      "--description", "[linear] linear_id=lin-due linear_url=https://linear.app/ENG-DUE",
      "--body", "linked", "--deadline", "2026-01-03", "--assignee", "ada@example.com",
    ],
  );
  const fresh = spawnFixturePm(
    ["--path", root, "create", "--title", "Fresh due", "--status", "open", "--priority", "1", "--description", "fresh", "--deadline", "2026-01-04", "--assignee", "ada@example.com"],
  );
  assert.equal(linked.status, 0, linked.stderr);
  assert.equal(fresh.status, 0, fresh.stderr);
  await withLinearEnv(server.url, async () => {
    const { result } = await dispatch.exporter({ push: true, team: "ENG" });
    const r = result as { created: number; updated: number };
    assert.equal(r.created, 1);
    assert.equal(r.updated, 1);
  });
  assert.equal(mutations, 2);
});

test("export --push resolves a cycle tag to a concrete cycleId on the create input", async (t) => {
  let lastCreateInput: Record<string, unknown> | undefined;
  const server = await startLinearServer(({ query, variables }) => {
    if (query?.includes("teams(")) return { body: teamResponse() };
    const input = (variables as { input?: Record<string, unknown> }).input;
    lastCreateInput = input;
    return { body: mutationOk("ENG-CYC") };
  });
  const { root, dispatch } = await networkWorkspace(t, server);
  createWorkspaceItem(root, "Cycled", ["--status", "open", "--priority", "2", "--description", "fresh", "--tags", "cycle:Q3,bug"]);

  await withLinearEnv(server.url, async () => {
    await dispatch.exporter({ push: true, team: "ENG" });
  });
  assert.equal(lastCreateInput?.cycleId, "cyc-q3", "cycle:Q3 tag resolved to the team cycle id");
});

test("export --push isolates a per-item mutation failure and continues the batch", async (t) => {
  let mutations = 0, failedRows = 2, issues = 0;
  const server = await startLinearServer(({ query, variables }) => {
    const read = pushRead(query, variables);
    if (read) return read;
    mutations++;
    return { body: mutations <= failedRows ? JSON.stringify({ errors: [{ message: "boom" }] }) : mutationOk(`ENG-${++issues}`) };
  });
  const root = managedWorkspace(t, "pm-linear-net-", server);
  for (const title of ["A", "B"]) {
    const add = spawnFixturePm(["--path", root, "create", "--title", `Item ${title}`, "--status", "open", "--priority", "2", "--description", "fresh"]);
    assert.strictEqual(add.status, 0, `pm create failed: ${add.stderr}`);
  }
  const harness = await getHarness();
  await withLinearEnv(server.url, async () => {
    for (failedRows of [2, 1, 0]) for (const json of [false, true]) {
      mutations = 0;
      const { result, exitCode } = await harness.runExporter({ exporter: "linear", options: { push: true, team: "ENG" }, pmRoot: root, global: { json } });
      const receipt = result as { created: number; updated: number; skipped: number; success: boolean; exit_code: number };
      // An item that a round before created is linked and gets an update.
      assert.equal(receipt.created + receipt.updated, 2 - failedRows); assert.equal(receipt.skipped, failedRows);
      assert.equal(receipt.success, failedRows === 0); assert.equal(receipt.exit_code ?? 0, failedRows ? 1 : 0);
      assert.equal(exitCode ?? 0, failedRows ? 1 : 0, "every renderer preserves failed-row process status");
      assert.equal(mutations, 2, "both items attempted despite earlier failure");
    }
  });
});

test("identity export class: duplicate native provenance is retained for reads but never becomes a mutation plan or push", async (t) => {
  let mutations = 0;
  const server = await startLinearServer(({ query, variables }) => {
    const read = pushRead(query, variables);
    if (read) return read;
    mutations++; assert.notEqual(variables?.id, "remote-duplicate", "ambiguous target must never be submitted");
    return { body: mutationOk("ENG-independent") };
  });
  const root = managedWorkspace(t, "pm-linear-net-", server);
  for (const title of ["Duplicate A", "Duplicate B", "Independent"]) {
    const args = ["--path", root, "create", "--title", title, "--parent", "none"];
    if (title.startsWith("Duplicate")) args.push("--description", "[linear] linear_id=remote-duplicate linear_url=https://linear.app/issue/ENG-duplicate");
    const created = spawnFixturePm(args); assert.equal(created.status, 0, created.stderr);
  }
  const harness = await getHarness();
  await withLinearEnv(server.url, async () => {
    for (const json of [false, true]) for (const mode of ["read", "plan", "push"]) {
      mutations = 0;
      const output = await harness.runExporter({ exporter: "linear", pmRoot: root, options: { team: "ENG", push: mode === "push", dryRun: mode === "plan" }, global: { json } });
      const receipt = output.result as { skipped: number; created: number; updated: number; exported: number; mutations?: unknown[]; exportConflicts: unknown[]; payloads?: Array<{ title: string; action: string }> };
      assert.equal(output.exitCode, 1); assert.equal(receipt.skipped, 2); assert.equal(receipt.exportConflicts.length, 2); assert.equal(receipt.exported, 3);
      if (mode === "read" && json) {
        assert.ok(receipt.payloads, "JSON read previews retain every native payload");
        assert.equal(receipt.payloads.length, 3); assert.equal(receipt.payloads.filter((row) => row.action === "conflict").length, 2);
      }
      if (mode === "plan") assert.equal(receipt.mutations?.length, 1, "preview uses the apply path's unambiguous target selection");
      if (mode === "push") assert.deepEqual([receipt.created, receipt.updated], json ? [0, 1] : [1, 0], "the second push updates");
      assert.equal(mutations, mode === "push" ? 1 : 0);
    }
  });
});

for (const [title, team, response, error] of [
  ["surfaces a GraphQL error from the team lookup", "ENG", { errors: [{ message: "bad team query" }] }, /Linear API error resolving team ENG\. Check team permissions/],
  ["rejects an unknown team with NOT_FOUND", "NOPE", { data: { teams: { nodes: [] } } }, /Linear team "NOPE" not found/],
] as const) {
  test("resolveTeamContext " + title, async (t) => {
    const server = await startLinearServer(({ query }) => ({
      body: query?.includes("teams(") ? JSON.stringify(response) : "{}",
    }));
    const { dispatch } = await networkWorkspace(t, server);
    await withLinearEnv(server.url, async () => {
      await assert.rejects(() => dispatch.exporter({ push: true, team }), commandError(error));
    });
  });
}


// ---------------------------------------------------------------------------
// preflightLinear: missing key, skip-network, reachability ok / error / unreachable
// ---------------------------------------------------------------------------

test("the preflight override injects a USAGE sentinel when LINEAR_API_KEY is missing", async (t) => {
  const root = managedWorkspace(t, "pm-linear-net-");
  const harness = await getHarness();
  const dispatch = workspaceDispatch(harness, root);
  await withEnv({ LINEAR_API_KEY: undefined }, async () => {
    const pre = await harness.runPreflightOverride(preflightCtx(root, {}));
    const opts = (pre as { context?: { options?: Record<string, unknown> } }).context?.options ?? {};
    assert.ok(
      typeof opts["__linear_preflight_error"] === "string",
      "the override stashes the missing-key error on the sentinel option",
    );
    await assert.rejects(
      dispatch.command("linear sync", { team: "ENG", ...opts }),
      { code: "unknown_option", message: /__linear_preflight_error/ },
    );
    const run = await installLinearCli(root, new URL("../index.ts", import.meta.url));
    const home = path.join(root, "test-home");
    assertNoCliTelemetry(home, "package install");
    for (const format of [[], ["--json"]]) {
      await assert.rejects(
        run(["linear", "sync", "--team", "ENG", ...format]),
        (error: unknown) => {
          assert.ok(error instanceof Error && "code" in error && "stdout" in error && "stderr" in error);
          assert.equal(error.code, 2);
          assert.match(String(error.stdout) + String(error.stderr), /LINEAR_API_KEY is not set/);
          return true;
        },
      );
      assertNoCliTelemetry(home, "linear sync");
    }
  });
});

test("preflight skip-network mechanisms skip the reachability probe and pass", async (t) => {
  // A server is NOT started; if the probe ran it would fail. Each skip mechanism
  // must suppress the probe so the override returns {} with no sentinel.
  const harness = await getHarness();
  const root = managedWorkspace(t, "pm-linear-net-");
  await withEnv(
    { LINEAR_API_KEY: "lin_test", LINEAR_API_BASE_URL: "http://127.0.0.1:1/graphql" },
    async () => {
      const a = await harness.runPreflightOverride(
        preflightCtx(root, { "skip-preflight-network": true }),
      );
      assert.ok(!("__linear_preflight_error" in ((a as { context?: { options?: Record<string, unknown> } }).context?.options ?? {})), "skip-preflight-network suppresses the probe (no sentinel)");

      const b = await harness.runPreflightOverride(
        preflightCtx(root, { "no-preflight-network": true }),
      );
      assert.ok(!("__linear_preflight_error" in ((b as { context?: { options?: Record<string, unknown> } }).context?.options ?? {})), "no-preflight-network suppresses the probe (no sentinel)");
    },
  );
  // The env-var spelling is tested separately because it mutates a different
  // env key than LINEAR_API_BASE_URL.
  await withEnv(
    { LINEAR_API_KEY: "lin_test", LINEAR_API_BASE_URL: "http://127.0.0.1:1/graphql", LINEAR_PREFLIGHT_NO_NETWORK: "1" },
    async () => {
      const c = await harness.runPreflightOverride(preflightCtx(root, {}));
      assert.ok(!("__linear_preflight_error" in ((c as { context?: { options?: Record<string, unknown> } }).context?.options ?? {})), "LINEAR_PREFLIGHT_NO_NETWORK suppresses the probe (no sentinel)");
    },
  );
});

test("linear validate reports readiness offline without leaking the key", async (t) => {
  const { root, dispatch } = await networkWorkspace(t);
  await withEnv(
    { LINEAR_API_KEY: "lin_test_key", LINEAR_DEFAULT_TEAM: "ENG" },
    async () => {
      const { result } = await dispatch.command("linear validate", {}, true);
      const diag = result as {
        apiKeyPresent: boolean;
        apiKeyMasked: string;
        defaultTeam: string;
        readyForWrites: boolean;
        networkChecked: boolean;
      };
      assert.equal(diag.apiKeyPresent, true);
      assert.equal(diag.defaultTeam, "ENG");
      assert.equal(diag.readyForWrites, true);
      assert.equal(diag.networkChecked, false);
      assert.ok(!diag.apiKeyMasked.includes("lin_test_key"), "masked key must not leak");
    },
  );
});

test("linear validate without a key reports MISSING in the human-readable path", async (t) => {
  const { root, dispatch } = await networkWorkspace(t);
  await withEnv({ LINEAR_API_KEY: undefined, LINEAR_DEFAULT_TEAM: undefined }, async () => {
    const { result } = await dispatch.command("linear validate", {});
    const diag = result as { apiKeyPresent: boolean; readyForWrites: boolean };
    assert.equal(diag.apiKeyPresent, false);
    assert.equal(diag.readyForWrites, false);
  });
});

for (const [title, viewer, json, errors] of [
  ["succeeds when the viewer resolves", { data: { viewer: { id: "viewer-1" } } }, false, []],
  ["fails on a GraphQL error from the viewer", { errors: [{ message: "https://example.invalid/webhook/synthetic-secret" }] }, false, [/Linear API rejected the credentials/]],
  ["reports a typed field diagnostic for a malformed viewer id", { data: { viewer: { id: null } } }, true,
    [/source_invalid: viewer\.viewer\.id/, /matching the documented schema/]],
  ["fails when the API is unreachable", undefined, true, [/Linear API unreachable/]],
] as const) {
  test("linear validate --check-network " + title, async (t) => {
    const server = viewer ? await startLinearServer(({ query }) => ({
      body: query?.includes("viewer") ? JSON.stringify(viewer) : "{}",
    })) : undefined;
    const { dispatch } = await networkWorkspace(t, server);
    await withLinearEnv(server?.url ?? "http://127.0.0.1:1/graphql", async () => {
      const { result } = await dispatch.command("linear validate", { "check-network": true }, json);
      if (errors.length === 0) assertReceiptFields(result, { networkChecked: true, networkOk: true });
      else {
        const diag = result as { networkOk: boolean; networkError?: string };
        assert.equal(diag.networkOk, false);
        for (const diagnostic of errors) assert.match(diag.networkError ?? "", diagnostic);
        assert.doesNotMatch(diag.networkError ?? "", /synthetic-secret/);
      }
    });
  });
}

test("a linked export requires a positive update acknowledgement and keeps provider strings private", async (t) => {
  const cases = [
    { data: {} },
    { data: { issueUpdate: { success: "true" } } },
    { data: { issueUpdate: { success: false } } },
    { errors: [{ message: "https://example.invalid/webhook/synthetic-secret" }] },
    { data: { issueUpdate: { success: true } } },
  ];
  let count = 0;
  const server = await startLinearServer(({ query, variables }) => pushRead(query, variables) ?? {
    body: JSON.stringify(cases[count++]),
  });
  const { root, dispatch } = await networkWorkspace(t, server);
  createWorkspaceItem(root, "Change this title", [
    "--description", "[linear] linear_id=remote-update linear_url=https://linear.app/ENG-1",
  ]);
  const messages: string[] = [];
  t.mock.method(console, "error", (message: string) => { messages.push(message); });
  await withLinearEnv(server.url, async () => {
    for (const [index] of cases.entries()) {
      const confirmed = index === cases.length - 1;
      const offset = messages.length;
      const response = await dispatch.exporter({ team: "ENG", push: true }, true);
      assertReceiptFields(response.result, { updated: Number(confirmed), skipped: Number(!confirmed), success: confirmed });
      assert.equal(response.exitCode ?? 0, confirmed ? 0 : 1);
      if (!confirmed) assert.match(messages.slice(offset).join("\n"), index < 2 ? /was not confirmed/ : /issueUpdate failed/);
    }
  });
  assert.equal(count, cases.length);
  assert.doesNotMatch(messages.join("\n"), /synthetic-secret/);
});

test("preview renders the default priority when the mapping omits it", async (t) => {
  const { root, dispatch } = await networkWorkspace(t);
  createWorkspaceItem(root, "Preview priority", ["--priority", "1"]);
  const response = await dispatch.exporter({ map: "priority=ignore" }, true);
  assert.equal((response.result as { payloads: { priority: number }[] }).payloads[0].priority, 0);
});
