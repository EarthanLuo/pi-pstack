# Changelog

## [0.16.0] - 2026-12-18

- Port pstack to a Pi package: `extensions/`, `skills/`, `prompts/`.
- Add the `pstack` extension: persistent `/poteto-mode`, `/setup-pstack`, injected role table, and `subagent` tool routing (agent resolution, role-to-model resolution, `inherit-parent` handling).
- Port skills from Cursor vocabulary to Pi: `subagent` tool, `AskUserQuestion`, `detached`, `explore` agent, worktree-based isolation, Pi session paths, role names instead of model slugs.
- Add prompt templates `/fix`, `/investigate`, `/ship`.
