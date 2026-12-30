import { execFile } from "node:child_process";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { cliFixtureEnv } from "./cli-fixture.ts";

/** Install the built extension in an owned fixture tracker and return its CLI runner. */
export async function installLinearCli(root: string, entry?: URL) {
  const source = join(root, "package-source");
  const manifestUrl = new URL(import.meta.resolve("@unbrained/pm-cli/package.json"));
  const manifest = JSON.parse(await readFile(manifestUrl, "utf8")) as { bin: { pm: string } };
  const cli = fileURLToPath(new URL(manifest.bin.pm, manifestUrl));
  await mkdir(source);
  if (entry === undefined) await cp(resolve("dist"), join(source, "dist"), { recursive: true });
  else {
    await mkdir(join(source, "dist"));
    await writeFile(join(source, "dist", "index.js"), `export { default } from ${JSON.stringify(entry.href)};
`);
  }
  await cp(resolve("manifest.json"), join(source, "manifest.json"));
  const exec = promisify(execFile);

  /** Run to process close with an isolated home and only synthetic provider credentials. */
  function run(args: string[], provider: { key?: string; url?: string } = {}) {
    return exec(process.execPath, [cli, "--pm-path", root, ...args], {
      cwd: root,
      timeout: 60_000,
      env: cliFixtureEnv({
        HOME: join(root, "test-home"),
        PATH: root,
        PM_AUTHOR: "fixture",
        GIT_CEILING_DIRECTORIES: tmpdir(),
        NODE_OPTIONS: process.env.NODE_OPTIONS,
        LINEAR_API_KEY: provider.key,
        LINEAR_API_BASE_URL: provider.url,
      }),
    });
  }

  await run(["package", "install", source, "--project"]);
  return run;
}
