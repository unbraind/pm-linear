/** Run the canonical fleet ESLint policy without package overrides. */
import { runLintGate } from "pm-ops/eslint";

process.exitCode = await runLintGate();
