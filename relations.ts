/**
 * What a Linear issue belongs to and what it waits for, as relations of its item.
 *
 * A relation is stored on the item of the issue that it points to in Linear, so
 * two syncs of different issues never store it twice. Each one names Linear as
 * its source, and the link marker of an item names the parent that Linear gave
 * it. A sync removes only those, and only when Linear no longer has them: a
 * relation that somebody made in pm stays.
 */
import type { RelationshipKindRegistry } from "@unbrained/pm-cli/sdk";

/** The source that a relation from Linear names in pm. */
const SOURCE = "linear";

/** Another issue as Linear names it beside a relation. */
interface OtherIssue {
  id: string;
  identifier: string;
}

/** The relations of an issue. Both are absent when they were not asked for. */
export interface LinearRelations {
  parent?: OtherIssue | null;
  /** Relations that other issues have to this one; `issue` is the other one, for example the blocker, or null when the key may not see it. */
  inverseRelations?: { nodes: Array<{ type: string; issue: OtherIssue | null }>; pageInfo: { hasNextPage: boolean } };
}

/** Whether the relations of an issue are all there: a long list is cut, and an issue that the key may not see has no id. */
export const relationsComplete = ({ inverseRelations }: LinearRelations): boolean =>
  Boolean(inverseRelations && !inverseRelations.pageInfo.hasNextPage && inverseRelations.nodes.every(({ issue }) => issue));

/** The part of a pm item that holds its relations. */
export interface RelatedItem {
  id?: string;
  parent?: string;
  /** The issue that Linear named as the parent at the last sync. */
  linearParent?: string;
  dependencies?: Array<{ id?: string; kind: string; source_kind?: string }>;
}

/** One relation to add or to remove, with the pm options that do it. */
export interface RelationChange {
  /** Identifier of the issue. */
  key: string;
  /** Identifier of the other issue, or the id of its item when Linear no longer names it. */
  other: string;
  relation: string;
  /** Id of the item to change. */
  item: string;
  options: { parent: string } | { unset: ["parent"] } | { dep: [string] } | { depRemove: [string] };
}

/** The pm value that names a dependency from Linear. */
export const linearDependency = (id: string, kind: string): string => `id=${id},kind=${kind},source_kind=${SOURCE}`;

/** The blockers of an item that came from Linear, as pm values. */
export function linearBlockers({ dependencies = [] }: RelatedItem): string[] {
  return dependencies.flatMap(({ id, kind, source_kind }) => id && kind === "blocked_by" && source_kind === SOURCE ? [linearDependency(id, kind)] : []);
}

/** Why the import did not write a relation. */
export interface RelationLeftOut {
  key: string;
  other: string;
  relation: string;
  reason: "not in the tracker" | "no pm kind" | "refused by pm";
}

/**
 * Compare the relations of issues with those of their items.
 *
 * Linear decides about a parent when it names one, or when it named the one that
 * the item has; any other parent stays. "blocks" becomes `blocked_by` on the blocked item and "related" the
 * kind that the registry has for it. Duplicates and Linear's own suggestions
 * say nothing about the work and are not read.
 *
 * @param issues - The issues whose items this import wrote or found unchanged.
 * @param itemOf - The item of an issue, by the id of the issue.
 * @param linearIdOf - The issue of an item, by the id of the item.
 * @param registry - The pm relationship kinds that the workspace knows.
 * @param ignores - Whether `--map` turns a field off.
 * @returns The changes in the order of the issues, and the relations that cannot be written.
 */
export function planRelations(
  issues: ReadonlyArray<LinearRelations & OtherIssue>,
  itemOf: (linearId: string) => RelatedItem | undefined,
  linearIdOf: (item: string) => string | undefined,
  registry: RelationshipKindRegistry,
  ignores: (field: "parent" | "relations") => boolean,
): { changes: RelationChange[]; leftOut: RelationLeftOut[] } {
  const changes: RelationChange[] = [], leftOut: RelationLeftOut[] = [];
  const kinds: Record<string, string | undefined> = { blocks: registry.resolve("blocked_by")?.kind, related: registry.resolve("related")?.kind };
  for (const issue of issues) {
    const { id, identifier: key, parent, inverseRelations } = issue;
    const own = itemOf(id);
    if (!own?.id) continue;
    if (parent && !ignores("parent")) {
      const target = itemOf(parent.id)?.id, named = { key, other: parent.identifier, relation: "parent" };
      if (!target) leftOut.push({ ...named, reason: "not in the tracker" });
      else if (target !== own.parent) changes.push({ ...named, item: own.id, options: { parent: target } });
    }
    if (parent === null && !ignores("parent") && own.parent && own.linearParent && itemOf(own.linearParent)?.id === own.parent) {
      changes.push({ key, other: own.parent, relation: "parent", item: own.id, options: { unset: ["parent"] } });
    }
    if (!inverseRelations || ignores("relations")) continue;
    const present = own.dependencies ?? [], shown = new Set<string>();
    for (const { type, issue: other } of inverseRelations.nodes) {
      if (!other || type !== "blocks" && type !== "related") continue;
      const kind = kinds[type], target = itemOf(other.id)?.id, named = { key, other: other.identifier, relation: type };
      shown.add(`${kind} ${other.id}`);
      if (!kind || !target) leftOut.push({ ...named, reason: kind ? "not in the tracker" : "no pm kind" });
      else if (!present.some((row) => row.id === target && row.kind === kind)) changes.push({ ...named, item: own.id, options: { dep: [linearDependency(target, kind)] } });
    }
    // A relation that is missing in an incomplete list can still exist.
    if (!relationsComplete(issue)) continue;
    for (const { id: target, kind, source_kind } of present) {
      const other = target && linearIdOf(target);
      if (source_kind !== SOURCE || !other || shown.has(`${kind} ${other}`)) continue;
      changes.push({ key, other: target, relation: kind, item: own.id, options: { depRemove: [linearDependency(target, kind)] } });
    }
  }
  return { changes, leftOut };
}

/** The pm options of an update that writes relations. */
export type RelationOptions = { parent?: string; unset?: string[]; dep?: string[]; depRemove?: string[] };

/** Join changes of one item into the options of one update. */
function relationOptions(changes: readonly RelationChange[]): RelationOptions {
  const joined: RelationOptions = {};
  for (const { options } of changes) for (const [key, value] of Object.entries(options)) {
    if (key === "parent") joined.parent = value as string;
    else (joined[key as "unset" | "dep" | "depRemove"] ??= []).push(...value as string[]);
  }
  return joined;
}

/**
 * Write changes with one update per item.
 *
 * When pm refuses an update, each of its relations is tried on its own, so that
 * only the refused one is left out. A refusal can depend on another change: an
 * issue cannot go below its own child before the child has moved. The refused
 * ones are therefore tried again as long as one more of them succeeds.
 *
 * @param changes - The changes of a plan.
 * @param update - Writes options to an item and throws when pm refuses them.
 * @returns The written changes, and the refused ones with the last answer of pm.
 */
export async function writeRelations(changes: readonly RelationChange[], update: (item: string, options: RelationOptions) => Promise<unknown>): Promise<{ written: RelationChange[]; refused: Map<RelationChange, string> }> {
  const written: RelationChange[] = [];
  let refused = new Map<RelationChange, string>();
  /** Write some changes of one item. */
  const attempt = async (item: string, some: RelationChange[]): Promise<boolean> => {
    try { await update(item, relationOptions(some)); written.push(...some); return true; }
    catch (error) { for (const change of some) refused.set(change, (error as Error).message); return false; }
  };
  for (let open = [...changes], before = Infinity; open.length && open.length < before;) {
    before = open.length;
    refused = new Map();
    for (const item of new Set(open.map((change) => change.item))) {
      const own = open.filter((change) => change.item === item);
      if (own.length > 1 && await attempt(item, own)) continue;
      for (const change of own) if (await attempt(item, [change])) refused.delete(change);
    }
    open = [...refused.keys()];
  }
  return { written, refused };
}
