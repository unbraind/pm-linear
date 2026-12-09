/** Shared invocations for the packed consumer checks. */
import { join } from "node:path";

/** Describe local, global, and one-shot launchers for an already provisioned host. */
export function packedHostModes(
  local: string, global: string, npmBin: string, bunBin: string, hostPackage: string,
  bunEnv: { BUN_INSTALL_BIN: string; BUN_INSTALL_GLOBAL_DIR: string },
) {
  return [
    { name: "project-local", bin: join(local, "node_modules/.bin/pm"), args: [], vars: {} },
    { name: "npm-global", bin: join(global, "bin/pm"), args: [], vars: {} },
    { name: "bun-global", bin: join(bunEnv.BUN_INSTALL_BIN, "pm"), args: [], vars: bunEnv },
    { name: "npx", bin: npmBin, args: ["exec", "--yes", `--package=${hostPackage}`, "--", "pm"], vars: {} },
    { name: "bunx", bin: bunBin, args: ["x", "--package", hostPackage, "pm"], vars: bunEnv },
  ];
}
