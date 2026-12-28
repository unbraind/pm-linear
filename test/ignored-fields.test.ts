/** What a sync does with the fields that `--map <field>=ignore` leaves to pm. */
import assert from "node:assert/strict";
import test from "node:test";
import { type LinearIssue, buildItemPlan, parseFieldMap } from "../index.ts";
import { issue } from "./support/linear-fixtures.ts";
import { workedItem } from "./support/worked-item.ts";

const REMOTE = issue("ENG-1", { assignee: { name: "Ada", email: null } as LinearIssue["assignee"] });

test("an existing item keeps the values of ignored fields", async (t) => {
  const mine = { title: "My title", status: "blocked", priority: 1, tags: ["bug", "mine"], body: "My words" };
  const sync = await workedItem(t, REMOTE, ["--title", mine.title, "--status", mine.status, "--blocked-reason", "Waits for a key", "--priority", "1", "--add-tags", "mine", "--body", mine.body]);
  assert.deepEqual(await sync({ map: "title=ignore,description=ignore,status=ignore,priority=ignore,labels=ignore" }), mine);
  assert.deepEqual(await sync({ map: "title=ignore,labels=ignore" }), { ...mine, status: "in_progress", priority: 2, body: "Body ENG-1" });
  assert.deepEqual(await sync(), { title: "[ENG-1] Title ENG-1", status: "in_progress", priority: 2, tags: ["bug"], body: "Body ENG-1" }, "without it Linear decides");
});

test("an ignored status does not open a closed item again", async (t) => {
  const sync = await workedItem(t, REMOTE, ["--status", "closed", "--close-reason", "Done in pm"]);
  assert.equal((await sync({ map: "status=ignore" })).status, "closed");
});

test("tags stay with the field that they belong to", () => {
  const remote = issue("ENG-1", { estimate: 5, customer: { name: "Acme" } as LinearIssue["customer"] });
  const before = ["mine", "estimate:3", "customer:Old"];
  /** The tags after an import with a field map. */
  const tags = (map: string, previous: string[] = before) => buildItemPlan(remote, {}, parseFieldMap(map), undefined, undefined, previous).tags.sort();
  assert.deepEqual(tags("labels=ignore"), ["customer:Acme", "estimate:5", "mine"]);
  const labelled = { ...remote, customer: null, labels: { nodes: [{ name: "customer:VIP" }] } };
  assert.deepEqual(buildItemPlan(labelled, {}, { labels: "ignore" }, undefined, undefined, ["customer:VIP", "customer:Old"]).tags, ["customer:VIP", "estimate:5"], "a label that looks like a customer");
  assert.deepEqual(tags("estimate=ignore,customer=ignore"), ["bug", "customer:Old", "estimate:3"]);
  assert.deepEqual(tags("labels=ignore,estimate=ignore,customer=ignore", []), [], "a new item has none of them");
});
