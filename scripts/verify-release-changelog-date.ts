/** Run the shared changelog date verifier against this repository. */
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { main } from "pm-ops/release-changelog-date";

export * from "pm-ops/release-changelog-date";

const script = process.argv[1];
if (script !== undefined && import.meta.url === pathToFileURL(resolve(script)).href) {
  main(resolve(import.meta.dirname, ".."), new Date().toISOString().slice(0, 10));
}
