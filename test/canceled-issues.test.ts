/** Issues that Linear canceled are canceled in pm, not done. */
import assert from "node:assert/strict";
import test from "node:test";
import { buildExportMutationPlan, itemToLinearPayload } from "../index.ts";
import { issue } from "./support/linear-fixtures.ts";
import { workedItem } from "./support/worked-item.ts";

const CANCELED = issue("ENG-1", { state: { name: "Won't fix", type: "canceled" } });

test("a sync cancels an item that an older import closed", async (t) => {
  const sync = await workedItem(t, CANCELED, ["--status", "closed", "--close-reason", "Linear issue ENG-1 terminal", "--force"]);
  assert.equal((await sync()).status, "canceled");
  assert.equal((await sync()).status, "canceled", "and leaves it so");
});

test("an export leaves the state of a canceled issue alone, unless a map names one", () => {
  const payload = itemToLinearPayload({ id: "pm-1", title: "Dropped", status: "canceled" } as Parameters<typeof itemToLinearPayload>[0]);
  assert.equal(buildExportMutationPlan(payload, {}, "ENG").targetStateName, null);
  assert.equal(buildExportMutationPlan(payload, { canceled: "Won't fix" }, "ENG").targetStateName, "Won't fix");
});
