import {
  attachFixtureProvider,
  plainTrackerFixture,
  schemaPage,
  readOnlyServer,
  cursorProvider,
  completePage,
  selectIssue,
  activateLinearHarness,
  findImported,
} from "./support/linear-fixtures.ts";
import { testTime } from "./support/time.ts";
import { testDepth } from "./support/depth.ts";
/** Unit provenance, real SDK persistence, replay and revision interleavings in non-git trackers. */
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PmClient, readSettings, normalizeItemId, getHistoryPath, readHistoryEntries, locateItem, readLocatedItem, serializeItemDocument, parseTags, toNonEmptyImportString, verifyHistoryEntries, getItemAt, runWithActiveExtensions } from "@unbrained/pm-cli/sdk";
import {
  encodeLinearEstimate,
  readLinearEstimate,
  linearEstimateScaleRevision,
  inspectLinearEstimates,
  syncLinearIssues,
  buildItemPlan,
  itemToLinearPayload,
  buildProvenance,
  deriveAtomicItemId,
  LinearEstimateRefusal,
  LinearSourceRefusal,
  previewLinearOwnership,
  type LinearEstimateTeam,
  type LinearEstimateMapping,
  type LinearEstimateReport,
  type LinearIssue,
  type SyncResult,
} from "../index.ts";

import { referenceLifecycle } from "./native-reference.ts";

const team: LinearEstimateTeam = { id: "team-a", key: "ENG", issueEstimationType: "fibonacci", issueEstimationAllowZero: false, issueEstimationExtended: false };
const mapping: LinearEstimateMapping = { teamId: team.id, scaleRevision: linearEstimateScaleRevision(team), entries: [{ points: 5, minutes: 240 }, { points: 0, minutes: 0 }] };
/** Fully selected issue including native values and whitespace variants. */
function issue(id = "remote-a"): LinearIssue {
  return { id, identifier: `ENG-${id.replaceAll("_", "-")}`, title: " Work ", description: " Body\r\ntext ", priority: 2, estimate: 5, team: { ...team },
    state: { name: "Queue", type: "unstarted" }, labels: { nodes: [{ name: "bug" }], pageInfo: { hasNextPage: false } } as LinearIssue["labels"],
    dueDate: "2026-12-01", assignee: { email: "agent@example.invalid", name: "Agent" }, cycle: { name: "Cycle" }, project: { name: "Project" }, customer: { name: "Customer" }, url: "https://linear.app/issue/ENG-1" };
}
/** Plain SDK tracker with no enclosing git discovery or extension hooks. */
const fixture = (t: TestContext) => plainTrackerFixture(t, "linear-units-", "units", true);
/** Match only typed sanitized refusals with an actionable remedy. */
function refusal(code = "estimate_input_invalid") {
  return (error: unknown) => { assert.ok(error instanceof LinearEstimateRefusal); assert.equal(error.code, code); assert.ok(error.remedy.length > 20); return true; };
}
/** Exercise the same import engine as every command/import alias. */
async function sync(root: string, value: LinearIssue, atomic = false, conversion?: LinearEstimateMapping, onEstimateBoundary?: (stage: string, id: string) => Promise<void>) {
  return syncLinearIssues({ team: value.team?.key ?? "ENG", limit: 10, atomic, forwardOnly: true, estimateMapping: conversion }, root,
    { fetchIssues: async () => [structuredClone(value)], onEstimateBoundary });
}

test("five points stay points; declared discrete mappings convert, stale scales invalidate only their team", async (t) => {
  const { root, pm } = await fixture(t);
  await sync(root, issue());
  let report = await inspectLinearEstimates({ team }, root);
  assert.equal(report.rows[0].points, 5); assert.equal(report.rows[0].minutes, null);
  const first = (await pm.get(report.rows[0].id, { depth: "deep" })).item;
  assert.equal(first.estimated_minutes, undefined);
  assert.equal(itemToLinearPayload(first).estimate, 5);
  assert.ok(!itemToLinearPayload(first).labels!.some((label) => label.startsWith("linear-estimate:")));
  await sync(root, issue(), true, mapping);
  report = await inspectLinearEstimates({ team }, root);
  assert.equal(report.rows[0].minutes, 240);
  const other = issue("remote-b"); other.team = { ...team, id: "team-b", key: "OPS" }; other.identifier = "OPS-1";
  await sync(root, other, true);
  const changed = { ...team, issueEstimationExtended: true };
  const stale = await inspectLinearEstimates({ team: changed }, root);
  assert.equal(stale.counts.invalidated, 1); assert.equal(stale.counts.foreign, 1); assert.equal(stale.rows[0].state, "scale_changed"); assert.equal(stale.rows[0].minutes, null);
  assert.equal((await inspectLinearEstimates({ team: other.team }, root)).counts.invalidated, 0);
  const newer = issue(); newer.team = changed;
  await sync(root, newer);
  assert.equal((await inspectLinearEstimates({ team: changed }, root)).rows[0].state, "mapping_stale");
  await assert.rejects(sync(root, newer, true, mapping), refusal("estimate_scope_mismatch"));
  const zero = issue("zero"); zero.estimate = 0;
  await sync(root, zero, false, mapping);
  assert.equal((await inspectLinearEstimates({ team }, root)).rows.find((row) => row.points === 0)?.minutes, 0);
  const missing = issue("missing"); missing.estimate = null;
  await sync(root, missing);
  assert.ok((await inspectLinearEstimates({ team }, root)).rows.some((row) => row.points === null && row.minutes === null));
});

test("one strict schema bounds input/output, producers round-trip, and malformed records fail alone", async (t) => {
  const { root, pm } = await fixture(t);
  for (const invalid of [null, 42, [], {}, { ...team, issueEstimationAllowZero: "false" }]) assert.throws(() => encodeLinearEstimate(invalid as unknown as LinearEstimateTeam, 5), refusal());
  assert.equal(readLinearEstimate(null as unknown as string[]).reason, "invalid");
  for (const points of [NaN, Infinity, -Infinity, -1, 1000001, Number.MAX_VALUE]) assert.throws(() => encodeLinearEstimate(team, points), refusal());
  for (const minutes of [NaN, Infinity, -1, 0.5, 175201, Number.MAX_VALUE]) assert.throws(() => encodeLinearEstimate(team, 5, { ...mapping, entries: [{ points: 5, minutes }] }), refusal());
  for (const extra of [{ unknown: true }, { entries: new Array(1) }, { entries: Array.from({ length: 65 }, () => ({ points: 5, minutes: 1 })) }, { entries: [{ points: 5, minutes: 1 }, { points: 5, minutes: 2 }] }]) assert.throws(() => encodeLinearEstimate(team, 5, { ...mapping, ...extra }), refusal());
  assert.throws(() => encodeLinearEstimate(team, 5, { ...mapping, teamId: "other" }), refusal("estimate_scope_mismatch"));
  for (let index = 0; index < testDepth(500); index++) {
    const points = index % 3 ? index / 2 : null;
    const encoded = encodeLinearEstimate({ ...team, issueEstimationType: index % 2 ? "future-scale" : "fibonacci" }, points);
    const read = readLinearEstimate([encoded]); assert.ok(read.contract);
    assert.equal(read.contract.points, points);
    assert.equal(read.contract.team.issueEstimationType, index % 2 ? "future-scale" : "fibonacci");
    assert.equal(encodeLinearEstimate(read.contract.team, read.contract.points, read.contract.mapping), encoded);
  }
  for (const points of [0, Number.MIN_VALUE, 1000000]) {
    const encoded = encodeLinearEstimate(team, points, { ...mapping, entries: [{ points, minutes: 175200 }] });
    assert.equal(readLinearEstimate([encoded]).contract?.points, points);
    assert.equal(readLinearEstimate([encoded]).contract?.mapping?.entries[0].minutes, 175200);
  }
  assert.equal(readLinearEstimate([]).reason, "missing");
  const good = encodeLinearEstimate(team, 5, mapping);
  assert.equal(readLinearEstimate([good, good]).reason, "ambiguous");
  for (const token of ["!", "a".repeat(16385), Buffer.from("{}").toString("hex"), "null", Buffer.from(JSON.stringify({ ...readLinearEstimate([good]).contract!, scaleRevision: "0".repeat(64) })).toString("hex")]) assert.equal(readLinearEstimate([`linear-estimate:${token}`]).reason, "invalid");
  for (const limit of [NaN, Infinity, -1, 0, 0.5, 101]) await assert.rejects(inspectLinearEstimates({ team, limit }, root), refusal());
  await sync(root, issue());
  await pm.create({ title: "Legacy", tags: '["estimate:5"]', unset: ["parent", "goal", "objective", "sprint", "release"] });
  await pm.create({ title: "Foreign", tags: JSON.stringify([good]), unset: ["parent", "goal", "objective", "sprint", "release"] });
  await pm.create({ title: "Broken", tags: '["linear-estimate:!"]', unset: ["parent", "goal", "objective", "sprint", "release"] });
  const result = await inspectLinearEstimates({ team, limit: 1 }, root);
  assert.equal(result.counts.invalid, 2); assert.equal(result.counts.legacy, 1); assert.equal(result.counts.matched, 1); assert.ok(JSON.stringify(result).length < 1500);
  const ignored = buildItemPlan(issue(), {}, { estimate: "ignore" }); assert.ok(!ignored.tags.some((tag) => tag.startsWith("estimate:") || tag.startsWith("linear-estimate:")));
  const forged = issue(); forged.labels.nodes.push({ name: good }); assert.equal(buildItemPlan(forged, {}).tags.filter((tag) => tag.startsWith("linear-estimate:")).length, 1);
  assert.ok(itemToLinearPayload(buildItemPlan(forged, {})).labels!.includes(good));
  for (const label of ["linear-estimate:legacy", "linear-native-label:!", "linear-native-label:ff", "linear-native-label:", `linear-native-label:${Buffer.from("estimate:9").toString("hex")}`, `linear-native-label:${Buffer.from(JSON.stringify({ format: "foreign", label: "estimate:9" })).toString("hex")}`]) assert.ok(itemToLinearPayload({ tags: [label] }).labels!.includes(label));
});

test("CLI JSON and TOON share the SDK verdict; strict guards and offline files precede provider reads", async (t) => {
  const { root } = await fixture(t);
  await sync(root, issue(), false, mapping);
  const harness = await activateLinearHarness();
  const scale = join(root, "scale.json"); await writeFile(scale, JSON.stringify(team));
  const expected = await inspectLinearEstimates({ team }, root);
  for (const global of [{ json: true }, {}]) {
    const result = await harness.runCommand({ command: "linear estimates", pmRoot: root, options: { team: " eng ", scale }, global });
    assert.deepEqual(result.result, expected);
  }
  const limited = await harness.runCommand({ command: "linear estimates", pmRoot: root, options: { team: " eng ", scale, limit: 1 }, global: { json: true } });
  assert.deepEqual(limited.result, expected);
  for (const options of [{}, { team: true }, { team: "ENG", scale: true }, { team: "ENG", scale, limit: true }, { team: "ENG", scale, limit: "Infinity" }, { team: "ENG", scale, limit: "" }, { team: "ENG", scale, limit: "0" }, { team: "OPS", scale }, { team: "ENG", scale: "missing.json" }, { team: "ENG", scale: root }]) {
    const result = await harness.runCommand({ command: "linear estimates", pmRoot: root, options, global: { json: true } });
    assert.equal(result.exitCode, 2); assert.match((result.result as { code: string }).code, /^estimate_/);
  }
  for (const contents of ["broken", " ".repeat(16385), "{}", JSON.stringify(team).padEnd(16385)]) {
    await writeFile(scale, contents);
    const result = await harness.runCommand({ command: "linear estimates", pmRoot: root, options: { team: "ENG", scale }, global: {} });
    assert.equal(result.exitCode, 2);
    assert.equal((result.result as { field: string }).field, contents === "{}" ? "estimate.id" : "estimate.scale");
  }
});

test("estimate files are checked for a regular entry before opening", async (t) => {
  const { root } = await fixture(t);
  const harness = await activateLinearHarness();
  const directory = join(root, "not-a-scale");
  await mkdir(directory);
  const open = fs.promises.open;
  let opens = 0;
  const tracker = t.mock.method(fs.promises, "open", (...args: Parameters<typeof open>) => {
    if (args[0] === directory) opens++;
    return open(...args);
  });
  syncBuiltinESMExports();
  try {
    const result = await harness.runCommand({ command: "linear estimates", pmRoot: root,
      options: { team: "ENG", scale: directory }, global: { json: true } });
    assert.equal(result.exitCode, 2);
    assert.equal((result.result as { field: string }).field, "estimate.scale");
    assert.equal(opens, 0, "a non-regular entry must be refused before opening");
  } finally {
    tracker.mock.restore();
    syncBuiltinESMExports();
  }
});

test("revision checks refuse peer transitions and ABA at every import boundary on one tracker", async (t) => {
  const { root, pm } = await fixture(t);
  for (const atomic of [false, true]) for (const boundary of ["observed", "inspect", "validated", "before_update", "before_write", "written", "after_write"]) {
    const value = issue(`${atomic}-${boundary}`);
    await sync(root, value, atomic);
    // Resolve through provider identity instead of assuming item ID punctuation normalization.
    const selected = (await pm.listAllComplete({ includeBody: true })).items.find((row) => row.description?.includes(value.id)); assert.ok(selected);
    const target = selected.id;
    let injected = false;
    Object.assign(value, { title: "Provider changed" });
    const result = await sync(root, value, atomic, undefined, async (stage, current) => {
      if (stage !== boundary || injected) return;
      assert.equal(current, target); injected = true;
      await pm.update(target, { title: "Peer owns this revision" });
      if (stage !== "after_write" && stage !== "written") { await pm.update(target, { title: selected.title }); }
    });
    assert.equal(injected, true, boundary);
    const read = (await pm.get(target, { depth: "deep" })).item;
    if (boundary === "after_write" || boundary === "written") assert.equal(read.title, "Peer owns this revision");
    else { assert.equal(read.title, selected.title); assert.equal(result.skipped, 1); }
  }
});

test("planning images and revisions form one SDK observation at every acquisition boundary", async (t) => {
  const { root, pm } = await fixture(t);
  const anchor = await pm.create({ title: "Peer relationship", type: "Epic", unset: ["parent", "goal", "objective", "sprint", "release"] });
  for (const atomic of [false, true]) for (const boundary of ["before_revision", "revision_history_read", "revision_document_read", "revision_captured"]) {
    for (const aba of [false, true]) {
      const value = issue(`snapshot-${atomic}-${boundary}-${aba}`);
      const independent = issue(`independent-${value.id}`);
      await syncLinearIssues({ team: "ENG", limit: 10, atomic, forwardOnly: true }, root, { fetchIssues: async () => [value, independent] });
      const rows = (await pm.listAllComplete({ includeBody: true })).items;
      const original = findImported(rows, value.id);
      const independentItem = findImported(rows, independent.id);
      let injected = false;
      let peer: (typeof rows)[number] | undefined;
      Object.assign(value, { title: "Provider must not replace peer" }); independent.title = "Independent target progresses";
      const result = await syncLinearIssues({ team: "ENG", limit: 10, atomic, forwardOnly: true }, root, {
        fetchIssues: async () => [value, independent],
        onEstimateBoundary: async (stage, id) => {
          if (injected || id !== original.id || stage !== boundary) return;
          injected = true;
          await pm.update(id, { title: "Peer title", body: "Peer\r\nbody", priority: 1, status: "in_progress",
            tags: JSON.stringify(["peer", "estimate:5", encodeLinearEstimate(team, 5, mapping)]), assignee: "Peer", deadline: "2027-01-01",
            parent: anchor.item.id, unset: ["goal", "objective", "sprint", "release"], estimatedMinutes: "777", dep: [`id=${anchor.item.id},kind=related_to`] });
          if (aba) await pm.update(id, { title: original.title, body: String(original.body ?? ""), priority: original.priority, status: original.status,
            tags: JSON.stringify(original.tags), assignee: original.assignee, deadline: original.deadline,
            unset: ["parent", "goal", "objective", "sprint", "release", "estimated_minutes"], clearDeps: true });
          peer = (await pm.listAllComplete({ includeBody: true })).items.find((row) => row.id === id);
        },
      });
      assert.equal(injected, true, boundary);
      assert.equal(result.skipped, 1, "a mixed planning image must be skipped");
      assert.deepEqual(result.estimateSkips, [{ id: original.id, reason: "superseded" }]);
      const after = (await pm.listAllComplete({ includeBody: true })).items;
      assert.deepEqual(after.find((row) => row.id === original.id), peer, "every SDK-read peer field and relationship survives");
      assert.equal(after.find((row) => row.id === independentItem.id)?.title, `[${independent.identifier}] ${independent.title}`);
      if (!aba) assert.equal((await inspectLinearEstimates({ team, limit: 100 }, root)).rows.find((row) => row.id === original.id)?.minutes, 240);
    }
  }
});

test("missing planning revisions never fall back to newer native state; stable mappings remain usable", async (t) => {
  const { root, pm } = await fixture(t);
  for (const atomic of [false, true]) {
    const value = issue(`unpaired-${atomic}`);
    await sync(root, value, atomic, mapping);
    const rows = (await pm.listAllComplete({ includeBody: true })).items;
    const original = findImported(rows, value.id);
    Object.assign(value, { title: "Stale unpaired plan" });
    const result = await syncLinearIssues({ team: "ENG", limit: 10, atomic, forwardOnly: true }, root, { readItems: async () => rows, fetchIssues: async () => [value] });
    assert.equal(result.skipped, 1, "an existing target requires a paired revision");
    assert.deepEqual(result.estimateSkips, [{ id: original.id, reason: "superseded" }]);
    assert.deepEqual((await pm.listAllComplete({ includeBody: true })).items.find((row) => row.id === original.id), original);
    const allowed = await sync(root, value, atomic);
    assert.equal(allowed.updated, 1);
    assert.equal((await inspectLinearEstimates({ team }, root)).rows.find((row) => row.id === original.id)?.minutes, 240);
    const deletion = await sync(root, value, atomic, undefined, async (stage, id) => {
      if (stage === "before_revision" && id === original.id) await pm.run("delete", { id, options: { force: true } });
    });
    assert.equal(deletion.skipped, 1);
    assert.ok(!(await pm.listAllComplete({ includeBody: true })).items.some((row) => row.id === original.id));
  }
  const another = issue("read-failure"); await sync(root, another);
  await assert.rejects(sync(root, another, false, undefined, async (stage) => { if (stage === "revision_history_read") throw new Error("Native read unavailable"); }), /Native read unavailable/);
});

/** Deterministic PRNG keeps 500 generated state-machine sequences reproducible. */
function random(seed: number) { let state = seed; return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state; }; }

test("seed 1620: 500 model-based import/export/sync sequences read state back through SDK", { timeout: testTime(5400000) }, async (t) => {
  const container = await fixture(t);
  const originalError = console.error; console.error = () => {};
  t.after(() => { console.error = originalError; });
  const rng = random(1620);
  const wire = { current: issue(), statuses: [] as Array<{ id: string; name: string; type: string }> };
  const server = readOnlyServer((query) => {
    const selected = selectIssue({ ...structuredClone(wire.current), updatedAt: "2026-10-29T00:00:00Z" }, query);
    return { data: query.includes("LinearSchema") ? schemaPage(team, wire.statuses)
      : query.includes("LinearOwnership") ? { issue: selected } : { issues: { nodes: [selected], pageInfo: completePage } } };
  });
  await attachFixtureProvider(t, server);
  const harness = await activateLinearHarness();
  const conversionFile = join(container.root, "conversion.json"); await writeFile(conversionFile, JSON.stringify(mapping));
  const routes = ["sdk", "sync", "linear", "linear-sync"];
  const routeCounts = new Map<string, number>();
  let generated = 0;
  for (let group = 0; group < Math.ceil(testDepth(500) / 50); group++) {
    const actualRoot = join(container.root, `actual-${group}`);
    await mkdir(actualRoot, { recursive: true });
    const actual = { root: actualRoot, pm: new PmClient({ cwd: actualRoot, pmRoot: actualRoot, noExtensions: true, author: "fixture" }) };
    await actual.pm.init("units");
    const modelRoot = await mkdtemp(join(tmpdir(), "linear-unit-model-"));
    await new PmClient({ cwd: modelRoot, pmRoot: modelRoot, noExtensions: true, author: "fixture" }).init("units");
    const model = new PmClient({ cwd: modelRoot, pmRoot: modelRoot, noExtensions: true, author: process.env.PM_AUTHOR ?? "pm-linear" });
    t.after(() => rm(modelRoot, { recursive: true, force: true }));
    const aParent = await actual.pm.create({ id: "anchor", title: "Scope", type: "Epic", unset: ["parent", "goal", "objective", "sprint", "release"] });
    await model.create({ id: "anchor", title: "Scope", type: "Epic", unset: ["parent", "goal", "objective", "sprint", "release"] });
    const statusNames: string[] = [];
    const roleChoices = [["active"], ["blocked"], ["terminal", "terminal_done"], ["terminal", "terminal_canceled"]];
    for (let index = 0; index < 5; index++) {
      const name = `custom-${group}-${index}-${(rng() >>> 8) % 100000}`;
      const role = roleChoices[(rng() >>> 8) % roleChoices.length]; statusNames.push(name);
      for (const pm of [actual.pm, model]) await pm.schemaAddStatus(name, { role });
    }
    wire.statuses = statusNames.map((name, index) => ({ id: `state-${index}`, name, type: "started" }));
    const settings = await readSettings(actual.root);
    const aId = deriveAtomicItemId("ENG", "ENG-model", settings.id_prefix, normalizeItemId);
    let known = false;
    const history: LinearIssue[] = [];
    for (let local = 0; local < Math.min(50, testDepth(500) - group * 50); local++) {
      const sequence = group * 50 + local;
      generated++;
      if (sequence % 100 === 0) process.stdout.write(`model sequences: ${sequence}/500\n`);
      const value = issue("model"); value.identifier = "ENG-model";
      value.title = ` ${(rng() >>> 8) % 9} Work ${sequence % 3 ? "" : "\r\n"} `;
      value.description = ` body ${(rng() >>> 8) % 11}${sequence % 2 ? "\r\n" : "\n"} detail `;
      value.estimate = [null, 0, 1, 3.5, 5, 8][(rng() >>> 8) % 6];
      value.priority = (rng() >>> 8) % 5; value.dueDate = (rng() >>> 8) % 2 ? null : "2026-12-01";
      value.assignee = (rng() >>> 8) % 2 ? null : { name: " Native Agent ", email: null };
      value.cycle = { name: ` C${(rng() >>> 8) % 3} ` }; value.customer = { name: ` Customer ${(rng() >>> 8) % 3} ` };
      value.labels.nodes = [{ name: ` tag-${(rng() >>> 8) % 5} ` }, { name: "constructor" }, ...(sequence % 17 === 0 ? [{ name: "estimate:9" }, { name: "cycle:foreign" }] : [])];
      const statusIndex = (rng() >>> 8) % 5; const status = statusNames[statusIndex];
      value.state = { name: status, type: statusIndex % 2 ? "started" : "completed" };
      // Each generated sequence mixes an import/replay, SDK reads and a provider export.
      // Replay values come from inputs actually applied earlier, never an invented normalized oracle.
      const selected = history.length && (rng() >>> 8) % 3 === 0 ? structuredClone(history[(rng() >>> 8) % history.length]) : value;
      for (const remote of sequence % 10 === 0 ? [selected, structuredClone(selected)] : [selected]) {
        history.push(structuredClone(remote));
        const conversion = sequence % 3 ? undefined : mapping;
        const statusMap = Object.fromEntries(statusNames.map((name) => [name, name]));
        // Random ambient focus must never supply relationships to create or update.
        if ((rng() >>> 8) % 2) await actual.pm.focus(aParent.item.id);
        const previous = known ? (await model.get(aId, { depth: "deep" })).item : undefined;
        const atomic = Boolean((rng() >>> 8) % 2);
        const input = { team: "ENG", limit: 10, atomic, forwardOnly: true, statusMap, estimateMapping: conversion };
        const preview = sequence % 25 === 0 ? await syncLinearIssues({ ...input, dryRun: true }, actual.root, { fetchIssues: async () => [remote] }) : undefined;
        wire.current = remote;
        const route = routes[sequence % routes.length]; routeCounts.set(route, (routeCounts.get(route) ?? 0) + 1);
        let applied: SyncResult;
        if (route === "sdk") applied = await syncLinearIssues(input, actual.root, { fetchIssues: async () => [remote] });
        else {
          const options = { team: "ENG", atomic, forwardOnly: true, skipPreflightNetwork: true, statusMap: statusNames.map((name) => `${name}=${name}`).join(","), ...(conversion ? { estimateMapping: conversionFile } : {}) };
          const dispatched = route === "sync" ? await harness.runCommand({ command: "linear sync", pmRoot: actual.root, options, global: { json: true } }) : await harness.runImporter({ importer: route, pmRoot: actual.root, options, global: { json: true } });
          assert.equal(dispatched.exitCode ?? 0, 0, `model route ${route}`);
          const receipt = dispatched.result as SyncResult & { imported?: number };
          applied = { ...receipt, synced: receipt.synced ?? receipt.imported ?? receipt.created + receipt.updated };
        }
        if (route === "sdk") assert.deepEqual(applied.issues, [remote], `fetched issue payload ${sequence}`);
        else assert.equal(Object.hasOwn(applied, "issues"), false, `compact CLI receipt ${sequence}`);
        if (preview) assert.deepEqual(preview.issues, [remote]);
        if (preview) for (const key of ["created", "updated", "skipped", "synced"] as const) assert.equal(preview[key], applied[key], `preview ${sequence} ${key}`);
        const points = remote.estimate ?? null;
        const previousContract = readLinearEstimate(previous?.tags ?? []).contract;
        const tags = [...remote.labels.nodes.map((label) => { const native = parseTags(JSON.stringify([label.name]))[0] ?? ""; return ["linear-estimate:", "linear-native-label:", "estimate:", "cycle:"].some((prefix) => native.startsWith(prefix)) ? `linear-native-label:${Buffer.from(JSON.stringify({ format: "pm-linear/label/1", linearId: remote.id, label: label.name })).toString("hex")}` : label.name; }), `cycle:${toNonEmptyImportString(remote.cycle!.name)}`, ...(points === null ? [] : [`estimate:${points}`]), `customer:${toNonEmptyImportString(remote.customer!.name)}`,
          encodeLinearEstimate(team, points, conversion ?? previousContract?.mapping)];
        const scope = previous?.parent;
        const lifecycle = await referenceLifecycle(modelRoot, previous, remote.state.name, remote.assignee?.name ?? undefined, `Linear issue ${remote.identifier} terminal`);
        const desired = { title: `[${remote.identifier}] ${remote.title}`, body: remote.description ?? "", priority: remote.priority === 0 ? 3 : remote.priority,
          tags: JSON.stringify(tags), description: buildProvenance(remote), ...(scope ? { parent: scope } : {}),
          ...lifecycle, unset: [...(!scope ? ["parent"] : []), "goal", "objective", "sprint", "release", ...(!remote.dueDate ? ["deadline"] : []), ...lifecycle.unset],
          ...(remote.dueDate ? { deadline: remote.dueDate } : {}) };
        if (known) await model.update(aId, desired);
        else { await model.create({ ...desired, id: aId }); known = true; }
        const actualItem = (await actual.pm.get(aId, { depth: "deep" })).item;
        const modelItem = (await model.get(aId, { depth: "deep" })).item;
        for (const field of ["title", "body", "status", "priority", "tags", "type", "author", "description", "deadline", "assignee", "parent", "goal", "objective", "sprint", "release", "dependencies", "estimated_minutes", "close_reason"] as const) assert.deepEqual(actualItem[field], modelItem[field], `sequence ${sequence} field ${field}`);
        const ownership = await previewLinearOwnership({ item: aId, statusMap }, actual.root);
        assert.ok(ownership.observation.fields.every((field) => field.local === field.provider), `sequence ${sequence}: every projected field must equal SDK-read applied state`);
        if (sequence % 25 === 0) {
          const acknowledged = await previewLinearOwnership({ item: aId, statusMap, base: ownership.observation }, actual.root);
          assert.ok(acknowledged.fields.every((field) => field.decision === "unchanged"), `sequence ${sequence}: acknowledged projection must replay unchanged`);
        }
        const exported = itemToLinearPayload(actualItem);
        assert.equal(exported.estimate, points ?? undefined);
        assert.ok(exported.labels!.every((label) => !label.startsWith("linear-estimate:")));
        const exportedThroughHost = await harness.runExporter({ exporter: "linear", pmRoot: actual.root, options: {}, global: { json: true } });
        const payload = (exportedThroughHost.result as { payloads: Array<{ linearId?: string; estimate?: number }> }).payloads.find((row) => row.linearId === remote.id);
        assert.ok(payload); assert.equal(payload.estimate, points ?? undefined);
      }
      if (local === 0) {
        // An unrelated native effort and relationship survive all following provider replays.
        for (const pm of [actual.pm, model]) await pm.update(aId, { parent: aParent.item.id, estimatedMinutes: "777", dep: [`id=${aParent.item.id},kind=related_to`] });
      }
    }
    const events = await readHistoryEntries(getHistoryPath(actual.root, aId), aId);
    assert.ok(events.length > 25);
  }
  assert.equal(generated, testDepth(500));
  assert.ok(routes.every((route) => (routeCounts.get(route) ?? 0) >= Math.floor(generated / routes.length)));
});

test("network inspection and every importer alias preserve the unit contract and typed refusals", async (t) => {
  const { root } = await fixture(t);
  const provider = issue();
  const state = { scale: { ...team }, mode: "valid", queries: [] as string[] };
  const { server } = cursorProvider(() => state.mode === "denied" ? 401 : 200, async ({ query }) => {
    state.queries.push(query);
    const data = query.includes("LinearEstimateScale") ? { teams: { nodes: state.mode === "empty" ? [] : [state.scale] } }
      : query.includes("LinearSchema") ? schemaPage(team, [{ id: "queue", ...provider.state }])
      : query.includes("viewer") ? { viewer: { id: "reader" } } : { issues: { nodes: [provider], pageInfo: completePage } };
    if (state.mode === "malformed") return "[]";
    return JSON.stringify({ data, ...(state.mode === "errors" ? { errors: [{ message: "denied" }] } : {}) });
  });
  await attachFixtureProvider(t, server);
  const harness = await activateLinearHarness();
  const file = join(root, "conversion.json"); await writeFile(file, JSON.stringify(mapping));
  for (const atomic of [false, true]) for (const route of ["sync", "linear", "linear-sync"]) {
    provider.description = atomic ? " CRLF\r\nbody " : " LF\nbody ";
    const options = { team: "ENG", estimateMapping: file, atomic, forwardOnly: true, skipPreflightNetwork: true };
    const result = route === "sync" ? await harness.runCommand({ command: "linear sync", pmRoot: root, options, global: { json: true } }) : await harness.runImporter({ importer: route, pmRoot: root, options, global: { json: true } });
    assert.equal(result.exitCode ?? 0, 0, JSON.stringify(result));
    const inspection = await harness.runCommand({ command: "linear estimates", pmRoot: root, options: { team: "ENG", limit: "1" }, global: { json: true } });
    assert.equal((inspection.result as LinearEstimateReport).rows[0].minutes, 240);
    const exported = await harness.runExporter({ exporter: "linear", pmRoot: root, options: {}, global: { json: true } }); assert.equal(exported.exitCode ?? 0, 0);
  }
  for (const mode of ["empty", "wrong", "errors", "denied"]) {
    state.mode = mode; if (mode === "wrong") state.scale = { ...team, key: "OPS" };
    const result = await harness.runCommand({ command: "linear estimates", pmRoot: root, options: { team: "ENG" }, global: {} });
    assert.equal(result.exitCode, 2); assert.equal((result.result as { code: string }).code, "estimate_scale_unavailable");
  }
  state.mode = "malformed";
  const malformed = await harness.runCommand({ command: "linear estimates", pmRoot: root, options: { team: "ENG" }, global: {} });
  assert.equal(malformed.exitCode, 2);
  assert.equal((malformed.result as { code: string }).code, "source_invalid");
  assert.equal((malformed.result as { field: string }).field, "response");
  delete process.env.LINEAR_API_KEY;
  const denied = await harness.runCommand({ command: "linear estimates", pmRoot: root, options: { team: "ENG" }, global: {} }); assert.equal(denied.exitCode, 2);
  await assert.rejects(inspectLinearEstimates({ team }, join(root, "missing")), refusal("estimate_local_unavailable"));
  assert.ok(state.queries.length > 10);
});

test("unit plans preview exact SDK effects and refuse foreign deterministic targets", async (t) => {
  const { root, pm } = await fixture(t);
  await assert.rejects(
    runWithActiveExtensions({ path: root, noExtensions: true }, () => pm.create({ title: "Refused nested cwd" })),
    { code: "invalid_argument_value", message: /nested SDK call cannot change the working directory/ },
  );
  const value = issue("preview");
  const options = { team: "ENG", limit: 10, atomic: true, forwardOnly: true, estimateMapping: mapping };
  const fetchIssues = async () => [value];
  const preview = await syncLinearIssues({ ...options, dryRun: true }, root, { fetchIssues });
  assert.equal((await pm.listAllComplete()).items.length, 0);
  const applied = await syncLinearIssues(options, root, { fetchIssues });
  for (const key of ["created", "updated", "skipped", "synced"] as const) assert.equal(preview[key], applied[key]);
  const unchangedPreview = await syncLinearIssues({ ...options, dryRun: true }, root, { fetchIssues });
  const unchanged = await syncLinearIssues(options, root, { fetchIssues }); assert.equal(unchangedPreview.synced, unchanged.synced);
  const again = await syncLinearIssues(options, root, { fetchIssues }); assert.equal(again.skipped, 0);
  assert.equal(again.synced, 0);
  const settings = await readSettings(root);
  const occupied = issue("occupied");
  const id = deriveAtomicItemId("ENG", occupied.identifier, settings.id_prefix, normalizeItemId);
  await pm.create({ id, title: "Unrelated context", unset: ["parent", "goal", "objective", "sprint", "release"] });
  const foreign = await sync(root, occupied, true); assert.equal(foreign.skipped, 1); assert.equal((await pm.get(id)).item.title, "Unrelated context");
  const conflicting = issue("mixed"); conflicting.team = { ...team, key: "OPS" };
  await assert.rejects(syncLinearIssues({ team: "ENG", limit: 10 }, root, { fetchIssues: async () => [conflicting] }), refusal("estimate_scope_mismatch"));
  const drift = issue("drift"); drift.team = { ...team, issueEstimationExtended: true };
  await assert.rejects(syncLinearIssues({ team: "ENG", limit: 10 }, root, { fetchIssues: async () => [value, drift] }), refusal("estimate_target_changed"));
  const legacy = issue("legacy"); delete legacy.team;
  await assert.rejects(syncLinearIssues({ team: "ENG", limit: 10 }, root, { fetchIssues: async () => [value, legacy] }), refusal());
});

test("forward failures retain completed items and peer edits without compensation", async (t) => {
  const { root, pm } = await fixture(t);
  for (const existing of [false, true]) for (const peer of [false, true]) {
    const value = issue(`compensate-${existing}-${peer}`);
    if (existing) await sync(root, value);
    Object.assign(value, { title: "Changed before deliberate failure" });
    const result = await sync(root, value, true, undefined, async (stage, id) => {
      if (stage === "after_write") { if (peer) await pm.update(id, { title: "Peer preserved" }); throw new Error("deliberate failure"); }
    });
    assert.equal(result.skipped, 0); assert.equal(result.synced, 1);
    assert.equal(result.importResults?.[0].code, "import_observer_failed");
    const after = (await pm.listAllComplete()).items.find((row) => row.description?.includes(value.id));
    assert.equal(after?.title, peer ? "Peer preserved" : `[${value.identifier}] ${value.title}`);
    const history = await readHistoryEntries(getHistoryPath(root, after!.id), after!.id);
    assert.ok(history.every((row) => row.op !== "restore" && row.op !== "delete"));
  }
});

test("custom terminal roles and retry reasons agree with the target SDK registry", async (t) => {
  const base = await fixture(t);
  for (const [index, role] of [[0, ["active"]], [1, ["terminal", "terminal_done"]], [2, ["terminal", "terminal_canceled"]]] as const) {
    const root = join(base.root, `registry-${index}`); await mkdir(root);
    const pm = new PmClient({ cwd: root, pmRoot: root, noExtensions: true, author: "fixture" }); await pm.init("units");
    const name = `custom-${index}`; await pm.schemaAddStatus(name, { role: [...role] });
    const value = issue(`roles-${index}`); value.state = { name, type: "started" };
    const reason = role.some((value) => value === "terminal") ? `Linear issue ${value.identifier} terminal` : undefined;
    const reference = await pm.create({ title: "Reference", status: name, closeReason: reason, unset: ["parent", "goal", "objective", "sprint", "release"] });
    for (const replay of [false, true]) {
      if (replay) await pm.update(reference.item.id, { title: reference.item.title });
      await syncLinearIssues({ team: "ENG", limit: 10, statusMap: { [name]: name } }, root, { fetchIssues: async () => [value] });
      const row = (await pm.listAllComplete()).items.find((item) => item.description?.includes(value.id)); assert.ok(row);
      const actual = (await pm.get(row.id, { depth: "deep" })).item;
      const expected = (await pm.get(reference.item.id, { depth: "deep" })).item;
      assert.equal(actual.close_reason, expected.close_reason, `registry ${index} replay ${replay}`);
      assert.equal(actual.status, expected.status);
    }
  }
});

test("post-write peer state is never rewritten after an observer failure", async (t) => {
  const { root, pm } = await fixture(t);
  const value = issue("producer-proof");
  const result = await sync(root, value, true, undefined, async (stage, id) => {
    if (stage === "written") await pm.update(id, { title: "Peer edit before ownership observation" });
    if (stage === "after_write") throw new Error("deliberate post-write failure");
  });
  assert.equal(result.created, 1); assert.equal(result.skipped, 0);
  assert.equal(result.importResults?.[0].code, "import_observer_failed");
  const item = (await pm.listAllComplete()).items.find((row) => row.description?.includes(value.id));
  assert.equal(item?.title, "Peer edit before ownership observation");
});

test("forward create lineages retry repeatedly without losing native history or freezing old inputs", async (t) => {
  const { root, pm } = await fixture(t);
  for (const atomic of [false, true]) {
    const values = [issue(`retry-a-${atomic}`), issue(`retry-z-${atomic}`)];
    const run = (onEstimateBoundary?: (stage: string, id: string) => Promise<void>) => syncLinearIssues(
      { team: "ENG", limit: 10, atomic, forwardOnly: true, estimateMapping: mapping }, root, { fetchIssues: async () => values, onEstimateBoundary });
    const settings = await readSettings(root);
    const ids = values.map((value) => deriveAtomicItemId("ENG", value.identifier, settings.id_prefix, normalizeItemId));
    for (const stage of ["observed", "inspect", "before_write", "validated", "before_update", "written", "after_write"]) {
      const prefixes = await Promise.all(ids.map((id) => readHistoryEntries(getHistoryPath(root, id), id)));
      values[1].title = ` New ${stage} title `; values[1].description = ` New ${stage}\r\nbody `;
      const failed = await run(async (current, id) => { if (current === stage && id === ids[1]) throw new Error("Item failure"); });
      assert.equal(failed.importMode, "forward-only");
      assert.equal(failed.skipped, ["written", "after_write"].includes(stage) ? 0 : 1);
      assert.ok((await pm.listAllComplete()).items.some((row) => row.id === ids[0]), "earlier item stays applied");
      const retry = await run(); assert.equal(retry.skipped, 0);
      for (const [index, id] of ids.entries()) {
        const history = await readHistoryEntries(getHistoryPath(root, id), id);
        assert.deepEqual(history.slice(0, prefixes[index].length), prefixes[index], "native history is append-only");
        assert.ok(history.every((row) => row.op !== "delete" && row.op !== "restore"));
      }
    }
    const referenceRoot = join(root, `reference-${atomic}`);
    const reference = new PmClient({ pmRoot: referenceRoot, noExtensions: true, author: process.env.PM_AUTHOR ?? "pm-linear" }); await reference.init("units");
    for (const [index, value] of values.entries()) {
      const plan = buildItemPlan(value, {}, {}, undefined, mapping);
      await reference.create({ ...plan, id: ids[index], tags: JSON.stringify(plan.tags), unset: ["parent", "goal", "objective", "sprint", "release"] });
      const actual = (await pm.get(ids[index], { depth: "deep" })).item;
      const expected = (await reference.get(ids[index], { depth: "deep" })).item;
      for (const field of ["title", "body", "status", "priority", "tags", "description", "deadline", "assignee", "parent", "goal", "objective", "sprint", "release", "dependencies", "estimated_minutes"] as const) assert.deepEqual(actual[field], expected[field], `${atomic}: SDK state ${field}`);
      const history = await readHistoryEntries(getHistoryPath(root, ids[index]), ids[index]);
      assert.equal(verifyHistoryEntries(history, (await getItemAt(ids[index], history.at(-1)!.ts, { pmRoot: root })).document).ok, true);
    }
    const replay = await run(); assert.equal(replay.synced, 0); assert.equal(replay.skipped, 0);
  }
});

test("forward retry revalidates every dependent update boundary against ordinary SDK writers", async (t) => {
  const { root, pm } = await fixture(t);
  const parent = await pm.create({ title: "Peer scope", type: "Epic", unset: ["parent", "goal", "objective", "sprint", "release"] });
  for (const atomic of [false, true]) for (const boundary of ["observed", "inspect", "before_write", "validated", "before_update", "written", "after_write"]) {
    const value = issue(`recovery-${atomic}-${boundary}`); await sync(root, value, atomic, mapping);
    const settings = await readSettings(root); const id = deriveAtomicItemId("ENG", value.identifier, settings.id_prefix, normalizeItemId);
    Object.assign(value, { title: "Fresh input requires an update" });
    let injected = false;
    let peer: Awaited<ReturnType<typeof pm.listAllComplete>>["items"][number] | undefined;
    const result = await sync(root, value, atomic, undefined, async (stage, target) => {
      if (target !== id || stage !== boundary || injected) return;
      injected = true;
      await pm.update(id, { title: "Peer wins", body: "Peer\r\nbody", tags: JSON.stringify(["estimate:5", encodeLinearEstimate(team, 5, mapping)]),
        parent: parent.item.id, unset: ["goal", "objective", "sprint", "release"], estimatedMinutes: "777", dep: [`id=${parent.item.id},kind=related_to`] });
      peer = (await pm.listAllComplete({ includeBody: true })).items.find((row) => row.id === id);
    });
    assert.equal(injected, true, boundary);
    if (!["written", "after_write"].includes(boundary)) { assert.equal(result.skipped, 1); assert.equal(result.importResults?.[0].code, "import_conflict"); }
    assert.deepEqual((await pm.listAllComplete({ includeBody: true })).items.find((row) => row.id === id), peer, `every peer field survives ${boundary}`);
  }
});

test("historical and malformed deletion records skip alone and never authorize identity reuse", async (t) => {
  const { root, pm } = await fixture(t);
  const mutations: Array<(record: Record<string, unknown>) => unknown> = [
    () => null, () => [], (record) => ({ ...record, format: "foreign" }), (record) => ({ ...record, unknown: true }),
    (record) => ({ ...record, version: Infinity }), (record) => ({ ...record, version: -1 }), (record) => ({ ...record, version: 0.5 }),
    (record) => ({ ...record, id: "foreign" }), (record) => ({ ...record, linearId: "foreign" }),
    (record) => ({ ...record, historyDigest: "0".repeat(64) }), (record) => ({ ...record, documentDigest: "0".repeat(64) }),
    (record) => ({ ...record, version: 999 }), (record) => ({ ...record, marker: "foreign" }),
  ];
  const raw = ["", "Compensate foreign", "Compensate foreign | linear-estimate-rollback:!", "Compensate foreign | linear-estimate-rollback:a",
    `Compensate foreign | linear-estimate-rollback:${"a".repeat(16386)}`, "Compensate foreign | linear-estimate-rollback:ff"];
  for (const [index, change] of [...mutations, ...raw.map((message) => () => message)].entries()) {
    const value = issue(`foreign-history-${index}`);
    await sync(root, value, true);
    const settings = await readSettings(root); const id = deriveAtomicItemId("ENG", value.identifier, settings.id_prefix, normalizeItemId);
    const original = await readHistoryEntries(getHistoryPath(root, id), id);
    const record: Record<string, unknown> = { format: "pm-linear/estimate-rollback/1", id, linearId: value.id, version: 1,
      marker: original[0].message ?? "historical", historyDigest: "0".repeat(64), documentDigest: "0".repeat(64) };
    const altered = change(record);
    const message = typeof altered === "string" ? altered : `Compensate ${record.marker} | linear-estimate-rollback:${Buffer.from(JSON.stringify(altered)).toString("hex")}`;
    await pm.run("delete", { id, options: { force: true, message } });
    const before = await readHistoryEntries(getHistoryPath(root, id), id);
    const independent = issue(`valid-peer-${index}`);
    const result = await syncLinearIssues({ team: "ENG", limit: 10, atomic: Boolean(index % 2), forwardOnly: true }, root, { fetchIssues: async () => [value, independent] });
    assert.equal(result.created, 1); assert.equal(result.skipped, 1);
    assert.deepEqual(result.estimateSkips, [{ id, reason: "foreign" }]);
    assert.deepEqual(await readHistoryEntries(getHistoryPath(root, id), id), before, "foreign history remains untouched");
    assert.ok(!(await pm.listAllComplete()).items.some((row) => row.id === id));
  }
  // A previously released ordinary create/delete stream has no owned rollback record.
  const value = issue("legacy-tombstone"); const settings = await readSettings(root);
  const id = deriveAtomicItemId("ENG", value.identifier, settings.id_prefix, normalizeItemId);
  await pm.create({ id, title: "Released legacy identity", unset: ["parent", "goal", "objective", "sprint", "release"] });
  await pm.run("delete", { id, options: { force: true } });
  assert.equal((await sync(root, value)).estimateSkips?.[0].reason, "foreign");
  // Must allow the genuine uninterrupted format written before rollback receipts existed.
  const legacy = issue("earlier-unit-writer"); await sync(root, legacy);
  const legacyRow = (await pm.listAllComplete()).items.find((row) => row.description?.includes(`linear_id=${legacy.id} `)); assert.ok(legacyRow);
  const birth = await readHistoryEntries(getHistoryPath(root, legacyRow.id), legacyRow.id);
  const marker = birth[0].message?.split(" | explicit_unset=")[0] ?? "historical-unit-import";
  await pm.run("delete", { id: legacyRow.id, options: { force: true, message: `Compensate ${marker}` } });
  assert.equal((await sync(root, legacy, true)).skipped, 1, "imports never resurrect deleted identities implicitly");
  await pm.restore(legacyRow.id, "1");
  assert.equal((await sync(root, legacy, true)).skipped, 0, "an explicitly SDK-restored historical record remains supported");
  for (const [index, contents] of ["{", "<<<<<<< foreign\n", "null\n", "[]\n"].entries()) {
    const malformed = issue(`unreadable-tombstone-${index}`);
    const target = deriveAtomicItemId("ENG", malformed.identifier, settings.id_prefix, normalizeItemId);
    const historyPath = getHistoryPath(root, target); await mkdir(dirname(historyPath), { recursive: true });
    await writeFile(historyPath, contents, { flag: "wx" });
    const independent = issue(`readable-target-${index}`);
    const result = await syncLinearIssues({ team: "ENG", limit: 10, atomic: true, forwardOnly: true }, root, { fetchIssues: async () => [malformed, independent] });
    assert.equal(result.created, 1); assert.equal(result.skipped, 1); assert.deepEqual(result.estimateSkips, [{ id: target, reason: "foreign" }]);
    assert.equal((await sync(root, malformed, true)).skipped, 1, "all-foreign batches do not write an empty journal");
  }
});

test("a peer revision cannot be replaced during forward retry planning", async (t) => {
  const { root } = await fixture(t);
  const peerMapping = { ...mapping, entries: [{ points: 5, minutes: 480 }] };
  for (const atomic of [false, true]) for (const boundary of ["observed", "inspect", "before_write", "validated", "before_update"]) {
    const value = issue(`tombstone-aba-${atomic}-${boundary}`); await sync(root, value, atomic, mapping);
    const settings = await readSettings(root); const id = deriveAtomicItemId("ENG", value.identifier, settings.id_prefix, normalizeItemId);
    let injected = false;
    let peerHistory: Awaited<ReturnType<typeof readHistoryEntries>> = [];
    Object.assign(value, { title: "Desired retry" });
    const result = await sync(root, value, atomic, undefined, async (stage, target) => {
      if (stage !== boundary || target !== id || injected) return;
      injected = true;
      await sync(root, { ...value, title: "Peer fresh input" }, false, peerMapping);
      peerHistory = await readHistoryEntries(getHistoryPath(root, id), id);
    });
    assert.equal(injected, true, boundary); assert.equal(result.skipped, 1);
    assert.deepEqual(await readHistoryEntries(getHistoryPath(root, id), id), peerHistory);
    assert.equal((await sync(root, value, atomic)).updated, 1);
    assert.equal((await inspectLinearEstimates({ team, limit: 100 }, root)).rows.find((row) => row.id === id)?.minutes, 480);
  }
});

test("estimate ignore mappings retain the same guarded forward retry contract", async (t) => {
  const { root, pm } = await fixture(t);
  for (const ignoreAgain of [false, true]) {
    const value = issue(`ignored-retry-${ignoreAgain}`);
    const failed = await syncLinearIssues({ team: "ENG", limit: 10, atomic: true, forwardOnly: true, fieldMap: { estimate: "ignore" } }, root, {
      fetchIssues: async () => [value], onEstimateBoundary: async (stage) => { if (stage === "after_write") throw new Error("Ignored observer failure"); },
    });
    assert.equal(failed.created, 1); assert.equal(failed.importResults?.[0].code, "import_observer_failed");
    const result = await syncLinearIssues({ team: "ENG", limit: 10, atomic: true, forwardOnly: true, ...(ignoreAgain ? { fieldMap: { estimate: "ignore" } } : {}) }, root, { fetchIssues: async () => [value] });
    assert.equal(result.created, 0); assert.equal(result.skipped, 0);
    const row = (await pm.listAllComplete()).items.find((item) => item.description?.includes(value.id)); assert.ok(row);
    assert.equal(itemToLinearPayload(row).estimate, ignoreAgain ? undefined : 5);
  }
});

test("forward producers and validators preserve SDK-native identity domains", async (t) => {
  const { root, pm } = await fixture(t);
  for (const [index, identifier] of ["ENG-native-123", `ENG-${"x".repeat(110)}`, `ENG-${"x".repeat(170)}`].entries()) {
    const name = `recovery-role-${index}-${random(42 + index)()}`;
    const roles = [["active"], ["blocked"], ["terminal", "terminal_canceled"]][index];
    await pm.schemaAddStatus(name, { role: roles });
    const reference = await pm.create({ title: "Registry reference", status: name, closeReason: "Reference terminal state", unset: ["parent", "goal", "objective", "sprint", "release"] });
    const value = { ...issue(`native-domain-${index}`), identifier, state: { name, type: "started" } };
    const settings = await readSettings(root); const id = deriveAtomicItemId("ENG", identifier, settings.id_prefix, normalizeItemId);
    const run = (onEstimateBoundary?: (stage: string, id: string) => Promise<void>) => syncLinearIssues({ team: "ENG", limit: 10, atomic: true, forwardOnly: true, statusMap: { [name]: name } }, root, { fetchIssues: async () => [value], onEstimateBoundary });
    const first = await run(async (stage) => { if (stage === "after_write") throw new Error("Native observer failure"); });
    assert.equal(first.created, 1); assert.equal(first.importResults?.[0].code, "import_observer_failed");
    const history = await readHistoryEntries(getHistoryPath(root, id), id);
    assert.equal(history.at(-1)?.op, "create"); assert.equal(verifyHistoryEntries(history).ok, true);
    Object.assign(value, { title: "Fresh native input" });
    const second = await run(async (stage) => { if (stage === "after_write") throw new Error("Native retry observer failure"); });
    assert.equal(second.updated, 1); assert.equal(second.skipped, 0);
    const result = await run(); assert.equal(result.synced, 0); assert.equal(result.skipped, 0);
    assert.ok((await pm.listAllComplete()).items.some((row) => row.id === id));
    const item = (await pm.get(id, { depth: "deep" })).item;
    assert.equal(item.id, id); assert.equal(item.status, reference.item.status);
  }
});

test("multi-item imports sort targets, replay without duplicates and isolate a superseded item", async (t) => {
  const { root, pm } = await fixture(t);
  const a = issue("batch-a"), z = issue("batch-z");
  const observed: string[] = [];
  /** Apply these two sources using a caller-supplied ordering and optional interleaving. */
  const apply = (issues: LinearIssue[], onEstimateBoundary?: Parameters<typeof sync>[4]) =>
    syncLinearIssues({ team: "ENG", limit: 10, atomic: true, forwardOnly: true }, root, { fetchIssues: async () => issues, onEstimateBoundary });
  const initial = await apply([z, a], async (stage, id) => { if (stage === "observed") observed.push(id); });
  assert.equal(initial.created, 2);
  const items = (await pm.listAllComplete()).items;
  const aId = items.find((item) => item.description?.includes(a.id))!.id;
  const zId = items.find((item) => item.description?.includes(z.id))!.id;
  assert.deepEqual(observed, [aId, zId]);
  const replay = await apply([a, z]);
  assert.equal(replay.synced, 0); assert.equal(replay.skipped, 0); assert.equal((await pm.listAllComplete()).items.length, 2);
  Object.assign(a, { title: "Changed A" });
  Object.assign(z, { title: "Changed Z" });
  let injected = false;
  const changed = await apply([z, a], async (stage, id) => {
    if (stage === "before_write" && id === aId && !injected) { injected = true; await pm.update(aId, { title: "Peer preserved" }); }
  });
  assert.equal(changed.updated, 1); assert.equal(changed.skipped, 1);
  assert.deepEqual(changed.estimateSkips, [{ id: aId, reason: "superseded" }]);
  assert.equal((await pm.get(aId)).item.title, "Peer preserved");
  assert.equal((await pm.get(zId)).item.title, `[${z.identifier}] Changed Z`);
});

test("provider labels resembling unit and cycle tags round-trip as literal labels", async (t) => {
  const { root, pm } = await fixture(t); const value = issue("label-collision");
  value.labels.nodes = [{ name: "estimate:9" }, { name: "cycle:foreign" }];
  value.cycle = { name: "Actual" }; await sync(root, value, true, mapping);
  const item = (await pm.listAllComplete({ includeBody: true })).items[0];
  const payload = itemToLinearPayload(item);
  assert.equal(payload.estimate, 5); assert.equal(payload.cycleName, "actual");
  assert.ok(payload.labels!.includes("estimate:9")); assert.ok(payload.labels!.includes("cycle:foreign"));
  assert.equal((await inspectLinearEstimates({ team }, root)).rows[0].minutes, 240);
  const longest = "estimate:" + "界".repeat(32759);
  const literal = issue("long-label"); literal.labels.nodes = [{ name: longest }];
  assert.ok(itemToLinearPayload(buildItemPlan(literal, {})).labels!.includes(longest));
});


test("model oracle normalizes hyphenated custom roles and never repeats terminal transitions", async (t) => {
  const { root, pm } = await fixture(t);
  const native = await pm.create({ title: "Oracle reference", unset: ["parent", "goal", "objective", "sprint", "release"] });
  let index = 0;
  for (const role of ["active", "blocked", "terminal_done", "terminal_canceled"]) {
    const name = `random-hyphenated-${index++}`;
    await pm.schemaAddStatus(name, { role: [role] });
    const before = (await pm.get(native.item.id, { depth: "deep" })).item;
    const transition = await referenceLifecycle(root, before, name, "Remote", "Model reason");
    await pm.update(native.item.id, { ...transition, title: name });
    const current = (await pm.get(native.item.id, { depth: "deep" })).item;
    const replay = await referenceLifecycle(root, current, name, "Remote", "Model reason");
    assert.equal(replay.status, undefined, `${role} replay omits normalized status`);
    assert.equal(replay.closeReason, undefined);
    if (role.startsWith("terminal")) assert.equal(current.close_reason, "Model reason");
    await pm.update(native.item.id, { ...replay, title: `${name} edited` });
    assert.equal((await pm.get(native.item.id, { depth: "deep" })).item.close_reason, current.close_reason);
  }
});

test("native label records preserve malformed, foreign and unowned tags as literal values", async (t) => {
  const { root, pm } = await fixture(t);
  const remote = issue("native-label");
  remote.labels.nodes = [{ name: "cycle:literal" }];
  await sync(root, remote);
  const inserted = (await pm.listAllComplete({ includeBody: true })).items[0];
  const canonical = inserted.tags!.find((tag) => tag.startsWith("linear-native-label:"))!;
  const labelRecord = (record: unknown) => "linear-native-label:" + Buffer.from(JSON.stringify(record)).toString("hex");
  const tags = ["linear-native-label:z", "linear-native-label:ff", labelRecord(null),
    labelRecord({ format: "pm-linear/label/1", linearId: "foreign", label: "cycle:literal" }),
    labelRecord({ format: "pm-linear/label/1", linearId: remote.id, label: "ordinary" })];
  await pm.update(inserted.id, { tags: JSON.stringify([canonical, ...tags]) });
  const persisted = (await pm.listAllComplete({ includeBody: true })).items[0];
  assert.deepEqual(itemToLinearPayload(persisted).labels?.sort(), ["cycle:literal", ...tags].sort());
  assert.deepEqual(itemToLinearPayload({ ...persisted, description: "" }).labels?.sort(), [canonical, ...tags].sort());
  assert.throws(() => buildItemPlan({ ...remote, id: "invalid label owner!" }, {}), {
    constructor: LinearSourceRefusal, field: "issue.labels.nodes.name",
  });
});

/** Seed two real linked items whose provider order differs from native dependency order. */
async function linkedPair(t: TestContext) {
  const { root, pm } = await fixture(t);
  const a = issue("pair-a"), z = issue("pair-z");
  const apply = () => syncLinearIssues({ team: "ENG", limit: 2 }, root, { fetchIssues: async () => [a, z] });
  assert.equal((await apply()).created, 2);
  const { items } = await pm.listAllComplete();
  return { root, pm, a, z, apply, aId: findImported(items, a.id).id, zId: findImported(items, z.id).id };
}

test("import observes native ordering and hierarchy in both directions", async (t) => {
  const { pm, a, z, aId, zId, apply } = await linkedPair(t);
  for (const kind of ["blocks", "child"]) {
    const edge = `id=${aId},kind=${kind}`;
    await pm.update(zId, { dep: [edge] });
    a.description = `Changed with ${kind}`;
    z.description = a.description;
    const updated = await apply();
    assert.deepEqual(updated.importResults?.map(({ id, action }) => [id, action]), [[zId, "updated"], [aId, "updated"]]);
    await pm.update(zId, { depRemove: [edge] });
  }
});

test("import refuses historical native relationship cycles and invalid edges before writing", async (t) => {
  const { root, pm, a, z, aId, zId, apply } = await linkedPair(t);
  const settings = await readSettings(root);
  for (const [id, parent] of [[aId, zId], [zId, aId]]) {
    const located = await locateItem(root, id, settings.id_prefix, settings.item_format);
    assert.ok(located);
    const { document } = await readLocatedItem(located);
    // Persist the historical shape with the real SDK serializer. The current
    // mutation API refuses this state, so it cannot produce the fixture.
    document.metadata.parent = parent;
    await writeFile(located.itemPath, serializeItemDocument(document, { format: located.item_format }));
  }
  Object.assign(a, { title: "Never written" });
  Object.assign(z, { title: "Never written" });
  const cycle = await apply();
  assert.equal(cycle.updated, 0);
  assert.deepEqual(cycle.estimateSkips, [{ id: aId, reason: "superseded" }, { id: zId, reason: "superseded" }]);
  const located = await locateItem(root, aId, settings.id_prefix, settings.item_format);
  assert.ok(located);
  const { document } = await readLocatedItem(located);
  document.metadata.parent = aId;
  await writeFile(located.itemPath, serializeItemDocument(document, { format: located.item_format }));
  const self = await apply();
  assert.equal(self.updated, 0);
  assert.deepEqual(self.estimateSkips, cycle.estimateSkips);
  assert.doesNotMatch((await pm.get(aId)).item.title ?? "", /Never written/);
});

test("import credits no update when a peer writes the desired value before native submission", async (t) => {
  const { root, pm } = await fixture(t);
  const remote = issue("native-noop");
  assert.equal((await sync(root, remote)).created, 1);
  const id = findImported((await pm.listAllComplete()).items, remote.id).id;
  remote.title = "Already applied";
  const updated = await sync(root, remote, false, undefined, async (stage) => {
    if (stage === "submit") await pm.update(id, { title: buildItemPlan(remote, {}).title });
  });
  assert.equal(updated.updated, 0);
  assert.deepEqual(updated.importResults?.map(({ action }) => action), ["unchanged"]);
  assert.equal((await pm.get(id)).item.title, `[${remote.identifier}] Already applied`);
});
