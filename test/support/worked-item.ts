/** An item that came from Linear, was changed in pm, and can be synced again. */
import type { TestContext } from "node:test";
import type { LinearIssue } from "../../index.ts";
import { rememberingLinear } from "./remembering-linear.ts";

/** A tracker with one item from Linear that someone changed in pm, and a way to sync it again. */
export async function workedItem(t: TestContext, remote: LinearIssue, changes: string[]) {
  const { pm, sync, items } = await rememberingLinear(t, [remote]);
  await sync();
  pm("update", items()[0]!.id, ...changes);
  /** Sync and return the item's own words and values. */
  return async (options: Record<string, unknown> = {}) => {
    await sync(options);
    const { title, status, priority, tags, body } = items()[0]!;
    return { title, status, priority, tags, body };
  };
}
