/** What Linear charges for a query. It always rejects one above 10,000 points (https://linear.app/developers/rate-limiting). */
import assert from "node:assert/strict";

const MAXIMUM = 10_000;

/** The points of a query: 0.1 for a property, 1 for an object, and a connection multiplies its children, page data included, by its page size, 50 when it names none. */
export function queryComplexity(query: string, variables: Record<string, unknown> = {}): number {
  const tokens = query.slice(query.indexOf("{")).replaceAll(/"[^"]*"/g, "text").match(/\([^()]*(?:\([^()]*\)[^()]*)*\)|[{}]|\w+(?=\s*:)\s*:|[$\w]+/g) ?? [];
  let at = 0;
  /** Read one selection between braces; `nodes` in it makes its field a connection. */
  const selection = (): { points: number; isConnection: boolean } => {
    let points = 0, isConnection = false;
    for (at++; tokens[at] !== "}"; at++) {
      const name = tokens[at]!;
      if (name.endsWith(":")) continue;
      const page = tokens[at + 1]?.startsWith("(") ? /\bfirst:\s*(\$?\w+)/.exec(tokens[++at]!)?.[1] : undefined;
      isConnection ||= name === "nodes";
      if (tokens[at + 1] !== "{") { points += 0.1; continue; }
      at++;
      const child = selection();
      const size = page?.startsWith("$") ? Number(variables[page.slice(1)]) : Number(page ?? 50);
      points += child.isConnection ? child.points * size : 1 + child.points;
    }
    return { points, isConnection };
  };
  return Math.ceil(selection().points);
}

/** Refuse a request as Linear would. */
export function assertAcceptedQuery(query: string, variables?: Record<string, unknown>): void {
  const points = queryComplexity(query, variables);
  assert.ok(points <= MAXIMUM, `Linear rejects this query: ${points} points\n${query}`);
}
