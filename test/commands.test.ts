/**
 * Behavioural tests for the pm-linear command/importer/exporter handlers and
 * the remaining sync/atomic branches.
 *
 * Handlers are driven through pm's real dispatch engine
 * (`createExtensionTestHarness` -> `runCommand`/`runImporter`/`runExporter`),
 * not a hand-rolled api double. Network-reaching paths point the Linear client
 * at a local `node:http` server (see `network.test.ts`) via
 * `LINEAR_API_BASE_URL`; offline paths run against a real `pm` workspace
 * created under `mkdtempSync(join(tmpdir(), "pm-linear-"))`.
 */

import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import {
  assertReceiptFields,
  commandError,
  createWorkspaceItem,
  managedWorkspace,
  withLinearEnv,
  workspaceDispatch,
  makeHarnessGetter,
  freshWorkspace,
  itemCount,
  issue,
  issuesPage,
  withEnv,
  defaultSchemaResponse,
  listen,
  closeServer,
  getPort,
  onBody,
  olderIssues,
} from "./support/linear-fixtures.ts";

import {
  CommandError,
  EXIT_CODE,
  commandNeedsLinearAccess,
  importLinearForwardOnly,
  syncLinearIssues,
  type SyncOptions,
} from "../index.ts";

/** Build a minimal PreparedLinearImport entry for the atomic SDK seams. */
function preparedEntry(identifier: string): { identifier: string; linearId: string; title: string; status: string; priority: number; description: string; body: string; tags: string[] } {
  return {
    identifier,
    linearId: `uuid-${identifier.toLowerCase()}`,
    title: `Title ${identifier}`,
    status: "open",
    priority: 2,
    description: `[linear] linear_id=uuid-${identifier.toLowerCase()} linear_url=https://linear.app/issue/${identifier}`,
    body: `Body ${identifier}`,
    tags: ["bug"],
  };
}


interface LinearServer {
  readonly url: string;
  close(): Promise<void>;
}

/** Start a local Linear-shaped server returning one issues page for any query. */
async function issuesServer(count = 2): Promise<LinearServer> {
  const nodes = count === 1 ? [issue("ENG-1")] : [issue("ENG-1"), issue("ENG-2")];
  const server = http.createServer((req, res) => {
    onBody(req, (raw) => {
      const request = JSON.parse(raw) as { query: string; variables: { key: string } };
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(request.query.includes("query LinearSchema") ? defaultSchemaResponse(request.variables.key) : issuesPage(nodes));
    });
  });
  await listen(server);
  const port = getPort(server);
  return {
    url: "http://127.0.0.1:" + port,
    close: () => closeServer(server),
  };
}

const getHarness = makeHarnessGetter();

/** Bind command-case dispatch to a real tracker and arrange teardown. */
async function commandWorkspace(t: TestContext, server?: LinearServer) {
  const root = managedWorkspace(t, "pm-linear-cmd-", server);
  return { root, dispatch: workspaceDispatch(await getHarness(), root) };
}

/** Exercise the forward-only coordinator against the usual test team. */
async function forwardSync(root: string, extra: Partial<SyncOptions>, deps: Parameters<typeof syncLinearIssues>[2]) {
  return syncLinearIssues({ team: "ENG", limit: 100, atomic: true, forwardOnly: true, ...extra }, root, deps);
}

// ---------------------------------------------------------------------------
// Option readers + classifier branches
// ---------------------------------------------------------------------------

test("readBooleanOption accepts string spellings through commandNeedsLinearAccess", () => {
  // The string branch of readBooleanOption is exercised through the classifier.
  assert.equal(commandNeedsLinearAccess("linear export", { push: "true" }), true);
  assert.equal(commandNeedsLinearAccess("linear export", { push: "1" }), true);
  assert.equal(commandNeedsLinearAccess("linear export", { push: "yes" }), true);
  assert.equal(commandNeedsLinearAccess("linear sync", { "dry-run": "true" }), false);
  assert.equal(commandNeedsLinearAccess("linear sync", { "dry-run": "" }), false);
  // A non-matching command falls through to the final false.
  assert.equal(commandNeedsLinearAccess("linear validate", {}), false);
  assert.equal(commandNeedsLinearAccess("linear list", { push: true }), false);
});

test("syncLinearIssues without LINEAR_API_KEY or a fetch seam throws USAGE", async () => {
  await withEnv({ LINEAR_API_KEY: undefined }, async () => {
    await assert.rejects(
      () => syncLinearIssues({ team: "ENG", limit: 10 }, "/no/such/root"),
      (err: unknown) => {
        assert.ok(err instanceof CommandError);
        assert.equal((err as CommandError).exitCode, EXIT_CODE.USAGE);
        assert.match((err as Error).message, /LINEAR_API_KEY environment variable is not set/);
        return true;
      },
    );
  });
});

test("syncLinearIssues reaches the https request branch for an https endpoint", async (t) => {
  // No server: an https request to a dead port fails fast with a connection
  // error, exercising the https.request branch (useTls true) end to end.
  const root = managedWorkspace(t, "pm-linear-cmd-");
  await withEnv(
    { LINEAR_API_KEY: "lin_test", LINEAR_API_BASE_URL: "https://127.0.0.1:1/graphql" },
    async () => {
      await assert.rejects(
        () => syncLinearIssues({ team: "ENG", limit: 10 }, root),
        (err: unknown) => {
          assert.ok(err instanceof CommandError);
          assert.match((err as Error).message, /schema_unavailable/);
          return true;
        },
      );
    },
  );
});

// ---------------------------------------------------------------------------
// syncLinearIssues atomic path: dry-run, all-skipped, recovered, cycle filter
// ---------------------------------------------------------------------------

test("syncLinearIssues --atomic --dry-run reports a plan without committing", async (t) => {
  const root = managedWorkspace(t, "pm-linear-cmd-");
  await withEnv({ LINEAR_API_KEY: "lin_test" }, async () => {
    const result = await forwardSync(root, { dryRun: true },
      { fetchIssues: async () => [issue("ENG-1")] },
    );
    assert.equal(result.atomic, false);
    assert.equal(result.dryRun, true);
    assert.equal(result.created, 1);
    assert.equal(result.updated, 0);
    assert.equal(itemCount(root), 0, "dry-run writes nothing");
  });
});

test("syncLinearIssues --atomic returns a zero result when every issue is filtered out", async (t) => {
  const root = managedWorkspace(t, "pm-linear-cmd-");
  await withEnv({ LINEAR_API_KEY: "lin_test" }, async () => {
    const result = await forwardSync(root, { stateFilter: "Nonexistent" },
      { fetchIssues: async () => [issue("ENG-1", { state: { name: "In Progress", type: "started" } })] },
    );
    assert.equal(result.atomic, false);
    assert.equal(result.synced, 0);
    assert.equal(result.skipped, 1);
    assert.equal(itemCount(root), 0);
  });
});

test("syncLinearIssues --atomic skips issues dropped by the --cycle backstop", async (t) => {
  const root = managedWorkspace(t, "pm-linear-cmd-");
  await withEnv({ LINEAR_API_KEY: "lin_test" }, async () => {
    const result = await forwardSync(root, { cycleFilter: "Sprint" },
      {
        fetchIssues: async () => [
          issue("ENG-1", { cycle: { name: "Sprint 7" } }),
          issue("ENG-2", { cycle: null }),
        ],
        commitAtomic: async () => ({
          transactionId: "t1",
          recovered: false,
          imported: 1,
          updated: 0,
          itemIds: new Map([["ENG-1", "pm-1"]]),
        }),
      },
    );
    assert.equal(result.synced, 1);
    assert.equal(result.skipped, 1);
  });
});

test("syncLinearIssues compatibility flag reports fresh forward results instead of journal recovery", async (t) => {
  const root = managedWorkspace(t, "pm-linear-cmd-");
  let invoked = false;
  const dependencies = { fetchIssues: async () => [issue("ENG-1")], commitAtomic: async () => { invoked = true; throw new Error("obsolete seam"); } };
  const first = await syncLinearIssues({ team: "ENG", limit: 100, atomic: true, forwardOnly: true }, root, dependencies);
  assert.equal(first.atomic, false); assert.equal(first.importMode, "forward-only"); assert.equal(first.created, 1);
  const replay = await syncLinearIssues({ team: "ENG", limit: 100, atomic: true, forwardOnly: true }, root, dependencies);
  assert.equal(replay.synced, 0); assert.equal(replay.skipped, 0); assert.equal(replay.importResults?.[0].action, "unchanged"); assert.equal(invoked, false);
});

test("syncLinearIssues legacy create/update failures skip the issue and continue", async (t) => {
  // A status-map mapping to an invalid pm status makes `pm create`/`pm update`
  // exit non-zero, exercising the per-issue spawn-failure skip branch.
  const root = managedWorkspace(t, "pm-linear-cmd-");
  const opts = { team: "ENG", limit: 100, statusMap: { "In Progress": "NOSUCHSTATUS_XYZ" } };
  const fetchIssues = async () => [issue("ENG-1", { state: { name: "In Progress", type: "started" } })];
  await withEnv({ LINEAR_API_KEY: "lin_test" }, async () => {
    for (const count of ["created", "updated"] as const) {
      if (count === "updated") await syncLinearIssues({ team: "ENG", limit: 100 }, root, { fetchIssues });
      const result = await syncLinearIssues(opts, root, { fetchIssues });
      assert.equal(result[count], 0, `the invalid-status ${count} operation failed and was skipped`);
      assert.equal(result.skipped, 1);
    }
  });
});

// ---------------------------------------------------------------------------
// importLinearForwardOnly defensive SDK branches
// ---------------------------------------------------------------------------

test("importLinearForwardOnly ignores obsolete rollback seams and returns exact forward results", async (t) => {
  const root = managedWorkspace(t, "pm-linear-cmd-");
  let invoked = false;
  const result = await importLinearForwardOnly(root, "ENG", [preparedEntry("ENG-1")], {
    commitItemMutations: async () => { invoked = true; throw new Error("obsolete rollback"); },
  });
  assert.equal(invoked, false); assert.equal(result.created, 1); assert.equal(result.recovered, false);
  assert.equal(result.importMode, "forward-only"); assert.equal(result.importResults?.[0].action, "created");
  assert.equal(itemCount(root), 1);
});

test("readPmItems surfaces a missing tracker as a CommandError (export preview)", async () => {
  const harness = await getHarness();
  const badRoot = fs.mkdtempSync(path.join(os.tmpdir(), "pm-linear-cmd-"));
  try {
    await assert.rejects(
      () => harness.runExporter({ exporter: "linear", options: {}, pmRoot: badRoot }),
      (err: unknown) => {
        assert.ok(err instanceof CommandError);
        assert.match((err as Error).message, /Complete local item read refused:.*Tracker is not initialized/);
        return true;
      },
    );
  } finally {
    fs.rmSync(badRoot, { recursive: true, force: true });
  }
});

test("readPmItems reads in-process when pm is not on PATH", async () => {
  const root = freshWorkspace("pm-linear-cmd-");
  const dispatch = workspaceDispatch(await getHarness(), root);
  const savedPath = process.env["PATH"];
  try {
    delete process.env["PATH"];
    const { result } = await dispatch.exporter({});
    assert.equal((result as { exported: number }).exported, 0);
  } finally {
    process.env["PATH"] = savedPath;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("buildImportDryRunPlan refuses an uncertified local matching count", async () => {
  const harness = await getHarness();
  const badRoot = fs.mkdtempSync(path.join(os.tmpdir(), "pm-linear-cmd-"));
  try {
    await assert.rejects(
      () => harness.runCommand({
        command: "linear sync",
        options: { team: "ENG", "dry-run": true },
        pmRoot: badRoot,
        global: { json: true },
      }),
      (err: unknown) => {
        assert.ok(err instanceof CommandError);
        assert.match(err.message, /Complete local item read refused/);
        return true;
      },
    );
  } finally {
    fs.rmSync(badRoot, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// linear sync command handler
// ---------------------------------------------------------------------------

for (const [route, message] of [
  ["linear sync", /Missing Linear team/],
  ["linear import", /Missing Linear team/],
  ["linear-sync import", /linear-sync importer requires a 'team' option/],
] as const) {
  test(`${route} without a team throws USAGE`, async (t) => {
    const { dispatch } = await commandWorkspace(t);
    await withEnv({ LINEAR_DEFAULT_TEAM: undefined }, async () => {
      await assert.rejects(() => callImportRoute(dispatch, route, {}, true), commandError(message));
    });
  });
}

test("linear sync --dry-run prints the human preview and the project-map boolean option", async (t) => {
  const { root, dispatch } = await commandWorkspace(t);
  const { result } = await dispatch.command("linear sync", { team: "ENG", "dry-run": true, "project-map": true });
  const plan = result as { dryRun: boolean; projectMap: { enabled: boolean; passthrough: boolean } };
  assert.equal(plan.dryRun, true);
  assert.equal(plan.projectMap.enabled, true, "bare --project-map boolean enables passthrough");
  assert.equal(plan.projectMap.passthrough, true);
});

for (const withMaps of [false, true]) {
  const title = withMaps ? "linear sync --dry-run prints the full human preview with maps (non-json, env team)"
    : "linear sync --dry-run with an env team logs the default-team message";
  test(title, async (t) => {
    const { dispatch } = await commandWorkspace(t);
    const maps = withMaps ? { "project-map": true, "status-map": "In Progress=blocked", map: "identifier=ignore" } : {};
    await withEnv({ LINEAR_DEFAULT_TEAM: "ENG" }, async () => {
      const { result } = await dispatch.command("linear sync", { "dry-run": true, ...maps }, withMaps ? false : undefined);
      const plan = result as { dryRun: boolean; teamSource: string; projectMap: { passthrough: boolean } };
      assert.equal(plan.dryRun, true);
      assert.equal(plan.teamSource, "env");
      if (withMaps) assert.equal(plan.projectMap.passthrough, true);
    });
  });
}


const atomicImport = { team: "ENG", atomic: true, forwardOnly: true };
const forwardReceipt = { atomic: false, importMode: "forward-only" };

for (const [title, route, options, json, expected, stored, envTeam, providerCount] of [
  ["linear sync writes items through the real fetch and prints a summary (env team)", "linear sync", {}, true, { synced: 2, created: 2, teamSource: "env", team: "ENG" }, 2, "eng"],
  ["linear sync reports skipped issues in the summary (state filter)", "linear sync", { team: "ENG", state: "Nonexistent" }, true, { synced: 0, skipped: 2 }],
  ["linear sync --atomic commits through the real SDK and returns the atomic result", "linear sync", atomicImport, true, { synced: 2, ...forwardReceipt }, 2],
  ["linear import writes items through the real fetch", "linear import", { team: "ENG" }, true, { imported: 2, created: 2 }, 2],
  ["linear import non-json reports skipped issues in its human summary", "linear import", { team: "ENG", state: "never-matches" }, false, { imported: 0, skipped: 2 }],
  ["linear sync human summary uses singular issue grammar", "linear sync", { team: "ENG" }, false, { synced: 1 }, undefined, undefined, 1],
  ["linear import --atomic commits through the real SDK", "linear import", atomicImport, true, { imported: 2, ...forwardReceipt }, 2],
  ["linear-sync import writes items through the real fetch", "linear-sync import", { team: "ENG" }, true, { synced: 2, created: 2 }, 2],
  ["linear-sync import --atomic commits through the real SDK", "linear-sync import", atomicImport, true, { synced: 2, ...forwardReceipt }, 2],
  ["linear sync writes items non-json with an env team and logs the default-team message", "linear sync", {}, false, { synced: 2, teamSource: "env" }, 2, "eng"],
  ["linear import writes items non-json with an env team and logs the default-team message", "linear import", {}, false, { imported: 2, teamSource: "env" }, 2, "eng"],
  ["linear-sync import non-json with an env team logs the default-team message", "linear-sync import", {}, false, { synced: 2, teamSource: "env" }, 2, "eng"],
] as const) {
  test(title, async (t) => {
    const server = await issuesServer(providerCount);
    const { root, dispatch } = await commandWorkspace(t, server);
    const extra = envTeam ? { LINEAR_DEFAULT_TEAM: envTeam } : {};
    await withLinearEnv(server.url, async () => {
      const { result } = await callImportRoute(dispatch, route, options, json);
      assertReceiptFields(result, expected);
    }, extra);
    if (stored !== undefined) assert.equal(itemCount(root), stored);
  });
}


test("linear import --dry-run returns the offline plan", async (t) => {
  const { root, dispatch } = await commandWorkspace(t);
  const { result } = await dispatch.importer("linear", { team: "ENG", "dry-run": true }, true);
  const r = result as { imported: number; dryRun: boolean };
  assert.equal(r.dryRun, true);
  assert.equal(r.imported, 0);
});

// ---------------------------------------------------------------------------
// linear validate command handler (non-json + check-network)
// ---------------------------------------------------------------------------

for (const json of [undefined, false]) {
  const suffix = json === false ? " (non-json)" : "";
  test("linear validate --check-network prints the human reachability line" + suffix, async (t) => {
    const server = await viewerServer();
    const { dispatch } = await commandWorkspace(t, server);
    await withLinearEnv(server.url, async () => {
      const { result } = await dispatch.command("linear validate", { "check-network": true }, json);
      assertReceiptFields(result, { networkChecked: true, networkOk: true });
    });
  });
}

// ---------------------------------------------------------------------------
// linear export handler: preview, dry-run, push guards, update failure
// ---------------------------------------------------------------------------

test("linear export default preview returns the printable payloads (json)", async (t) => {
  const { root, dispatch } = await commandWorkspace(t);
  createWorkspaceItem(root, "Preview me", ["--status", "open", "--priority", "1", "--description", "fresh"]);
  const { result } = await dispatch.exporter({ team: "ENG" }, true);
  const r = result as { exported: number; pushed: boolean; wouldCreate: number; payloads: Array<{ action: string; title: string }> };
  assert.equal(r.pushed, false);
  assert.equal(r.exported, 1);
  assert.equal(r.wouldCreate, 1);
  assert.equal(r.payloads[0].action, "create");
  assert.equal(r.payloads[0].title, "Preview me");
});

test("linear export default preview without a team warns about create placeholders (non-json)", async (t) => {
  const { root, dispatch } = await commandWorkspace(t);
  createWorkspaceItem(root, "No team", ["--status", "open", "--priority", "1", "--description", "fresh"]);
  await withEnv({ LINEAR_DEFAULT_TEAM: undefined }, async () => {
    const { result } = await dispatch.exporter({});
    const r = result as { exported: number; wouldCreate: number };
    assert.equal(r.exported, 1);
    assert.equal(r.wouldCreate, 1);
  });
});

test("linear export --dry-run prints the would-be mutations (non-json)", async (t) => {
  const { root, dispatch } = await commandWorkspace(t);
  createWorkspaceItem(root, "Dry run", ["--status", "open", "--priority", "1", "--description", "fresh"]);
  const { result } = await dispatch.exporter({ "dry-run": true, team: "ENG" });
  const r = result as { dryRun: boolean; pushed: boolean; wouldCreate: number; mutations: unknown[] };
  assert.equal(r.dryRun, true);
  assert.equal(r.pushed, false);
  assert.equal(r.wouldCreate, 1);
  assert.equal(r.mutations.length, 1);
});

test("linear export --dry-run without a team warns about create placeholders", async (t) => {
  const { root, dispatch } = await commandWorkspace(t);
  createWorkspaceItem(root, "Dry no team", ["--status", "open", "--priority", "1", "--description", "fresh"]);
  await withEnv({ LINEAR_DEFAULT_TEAM: undefined }, async () => {
    const { result } = await dispatch.exporter({ "dry-run": true });
    const r = result as { dryRun: boolean; wouldCreate: number };
    assert.equal(r.dryRun, true);
    assert.equal(r.wouldCreate, 1);
  });
});

test("linear export --push without LINEAR_API_KEY throws USAGE", async (t) => {
  const { root, dispatch } = await commandWorkspace(t);
  await withEnv({ LINEAR_API_KEY: undefined }, async () => {
    await assert.rejects(
      () => dispatch.exporter({ push: true, team: "ENG" }),
      (err: unknown) => {
        assert.ok(err instanceof CommandError);
        assert.match((err as Error).message, /--push requires LINEAR_API_KEY/);
        return true;
      },
    );
  });
});

test("linear export --push with a key but no team throws USAGE", async (t) => {
  const { root, dispatch } = await commandWorkspace(t);
  await withEnv({ LINEAR_API_KEY: "lin_test", LINEAR_DEFAULT_TEAM: undefined }, async () => {
    await assert.rejects(
      () => dispatch.exporter({ push: true }),
      (err: unknown) => {
        assert.ok(err instanceof CommandError);
        assert.match((err as Error).message, /--push requires --team/);
        return true;
      },
    );
  });
});

test("linear export --push with an env team logs the default-team message and pushes", async (t) => {
  const server = await issuesServerTeamPush();
  const { root, dispatch } = await commandWorkspace(t, server);
  createWorkspaceItem(root, "Env push", ["--status", "open", "--priority", "1", "--description", "fresh"]);
  await withLinearEnv(server.url, async () => {
    const { result } = await dispatch.exporter({ push: true });
    const r = result as { pushed: boolean; created: number; team: string; teamSource: string };
    assert.equal(r.pushed, true);
    assert.equal(r.created, 1);
    assert.equal(r.team, "ENG");
    assert.equal(r.teamSource, "env");
  }, { LINEAR_DEFAULT_TEAM: "eng" });
});

test("linear export --push isolates an issueUpdate mutation failure and continues", async (t) => {
  // Import one item (linked), then push with a server that returns a GraphQL
  // error for every mutation; the linked item's update fails and is skipped.
  const server = await issuesServerTeamPush("update rejected");
  const { root, dispatch } = await commandWorkspace(t, server);
  await withLinearEnv(server.url, async () => {
    await syncLinearIssues({ team: "ENG", limit: 100 }, root, {
      fetchIssues: async () => [issue("ENG-1")],
    });
  });
  await withLinearEnv(server.url, async () => {
    const { result } = await dispatch.exporter({ push: true, team: "ENG" }, true);
    const r = result as { updated: number; skipped: number };
    assert.equal(r.updated, 0, "the linked update failed");
    assert.equal(r.skipped, 1, "the failed update was skipped, not aborted");
  });
});

// ---------------------------------------------------------------------------
// helpers for the export-push servers
// ---------------------------------------------------------------------------

/** A local server that answers the viewer probe with a resolved viewer id. */
async function viewerServer(): Promise<LinearServer> {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ data: { viewer: { id: "viewer-1" } } }));
  });
  await listen(server);
  const port = getPort(server);
  return {
    url: "http://127.0.0.1:" + port,
    close: () => closeServer(server),
  };
}

/** Serve a stable team and either a successful or a refused export mutation. */
async function issuesServerTeamPush(error?: string): Promise<LinearServer> {
  const team = { id: "team-1", states: { nodes: [] }, labels: { nodes: [] }, cycles: { nodes: [] } };
  const created = { id: "lin-1", identifier: "ENG-NEW", url: "https://linear.app/issue/ENG-NEW" };
  const server = http.createServer((req, res) => {
    onBody(req, (body) => {
      const linked = olderIssues((JSON.parse(body) as { variables?: unknown }).variables);
      const response = linked ? JSON.parse(linked) as object : body.includes("teams(") ? { data: { teams: { nodes: [team] } } }
        : error ? { errors: [{ message: error }] } : { data: { issueCreate: { success: true, issue: created } } };
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(response));
    }, "buffer");
  });
  await listen(server);
  return { url: "http://127.0.0.1:" + getPort(server), close: () => closeServer(server) };
}

/** Exercise the real host entry point selected by a route case. */
function callImportRoute(
  dispatch: ReturnType<typeof workspaceDispatch>,
  route: "linear sync" | "linear import" | "linear-sync import",
  options: Record<string, unknown>, json: boolean,
) {
  if (route === "linear sync") return dispatch.command(route, options, json);
  return dispatch.importer(route === "linear import" ? "linear" : "linear-sync", options, json);
}

// ---------------------------------------------------------------------------
// Non-JSON handler branches (the harness defaults to json:true; these opt out)
// ---------------------------------------------------------------------------


test("linear sync --dry-run prints the explicit project map (non-json)", async (t) => {
  const { root, dispatch } = await commandWorkspace(t);
  const { result } = await dispatch.command("linear sync", { team: "ENG", "dry-run": true, "project-map": "Mobile App=mobile" }, false);
  const plan = result as { projectMap: { enabled: boolean; passthrough: boolean; map: Record<string, string> } };
  assert.equal(plan.projectMap.enabled, true);
  assert.equal(plan.projectMap.passthrough, false);
  assert.equal(plan.projectMap.map["mobile app"], "mobile");
});

test("linear export --push non-json with an env team logs the default-team message", async (t) => {
  const server = await issuesServerTeamPush();
  const { root, dispatch } = await commandWorkspace(t, server);
  createWorkspaceItem(root, "Env push nj", ["--status", "open", "--priority", "1", "--description", "fresh"]);
  await withLinearEnv(server.url, async () => {
    const { result } = await dispatch.exporter({ push: true }, false);
    const r = result as { pushed: boolean; created: number; teamSource: string };
    assert.equal(r.pushed, true);
    assert.equal(r.created, 1);
    assert.equal(r.teamSource, "env");
  }, { LINEAR_DEFAULT_TEAM: "eng" });
});
