/**
 * What a Linear issue belongs to and what it waits for, as relations of its item.
 *
 * A relation is stored on the item of the issue that it points to in Linear, so
 * two syncs of different issues never store it twice. Each one names Linear as
 * its source. A sync removes only those, and only when Linear no longer has
 * them: a relation that somebody made in pm stays.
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
  /** Relations that other issues have to this one; `issue` is the other one, for example the blocker. */
  inverseRelations?: { nodes: Array<{ type: string; issue: OtherIssue }>; pageInfo: { hasNextPage: boolean } };
}

/** An item with the relations it has. */
export interface RelatedItem {
  id?: string;
  parent?: string;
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
  options: { parent: string } | { dep: [string] } | { depRemove: [string] };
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
 * Linear decides about a parent when it names one; a parent that only pm knows
 * stays. "blocks" becomes `blocked_by` on the blocked item and "related" the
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
  for (const { id, identifier: key, parent, inverseRelations } of issues) {
    const own = itemOf(id);
    if (!own?.id) continue;
    if (parent && !ignores("parent")) {
      const target = itemOf(parent.id)?.id, named = { key, other: parent.identifier, relation: "parent" };
      if (!target) leftOut.push({ ...named, reason: "not in the tracker" });
      else if (target !== own.parent) changes.push({ ...named, item: own.id, options: { parent: target } });
    }
    if (!inverseRelations || ignores("relations")) continue;
    const present = own.dependencies ?? [], shown = new Set<string>();
    for (const { type, issue } of inverseRelations.nodes) {
      if (type !== "blocks" && type !== "related") continue;
      const kind = kinds[type], target = itemOf(issue.id)?.id, named = { key, other: issue.identifier, relation: type };
      shown.add(`${kind} ${issue.id}`);
      if (!kind || !target) leftOut.push({ ...named, reason: kind ? "not in the tracker" : "no pm kind" });
      else if (!present.some((row) => row.id === target && row.kind === kind)) changes.push({ ...named, item: own.id, options: { dep: [`id=${target},kind=${kind},source_kind=${SOURCE}`] } });
    }
    // Of too many relations only some are shown, so a missing one can still exist.
    if (inverseRelations.pageInfo.hasNextPage) continue;
    for (const { id: target, kind, source_kind } of present) {
      const other = target && linearIdOf(target);
      if (source_kind !== SOURCE || !other || shown.has(`${kind} ${other}`)) continue;
      changes.push({ key, other: target, relation: kind, item: own.id, options: { depRemove: [`id=${target},kind=${kind},source_kind=${SOURCE}`] } });
    }
  }
  return { changes, leftOut };
}

/** Join changes of one item into the options of one update. */
export function relationOptions(changes: readonly RelationChange[]): { parent?: string; dep?: string[]; depRemove?: string[] } {
  const all = changes.map(({ options }) => options as { parent?: string; dep?: string[]; depRemove?: string[] });
  const parent = all.find((options) => options.parent)?.parent, dep = all.flatMap((options) => options.dep ?? []), depRemove = all.flatMap((options) => options.depRemove ?? []);
  return { ...(parent ? { parent } : {}), ...(dep.length ? { dep } : {}), ...(depRemove.length ? { depRemove } : {}) };
}
