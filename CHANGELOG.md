# Changelog

## [Unreleased]

- `/poteto-mode` with no task in the TUI opens an AskUserQuestion-style tabbed form for the five prompt fields (goal, done check, proof, what you already know, real constraints). Only the goal is required; filled fields are sent as a labeled prompt, Esc cancels without changing the mode state, and non-TUI sessions keep the old notify fallback.
- Shrink the `/poteto-mode` form modules from 386 to 190 lines and cut per-key form handling and render cost by more than half: cache the static layout per width, drop whole-frame re-truncation, sync field text incrementally, and skip key parsing for printable input. Rendered frames and behavior are unchanged.

## [0.18.0] - 2026-12-18

- Package-owned skill visibility: `pi.skills` in `package.json` registers only the manual-use skills. The 24 `principle-*` skills, `poteto-mode`, `setup-pstack`, and the file-only skills (`ketchup-video`, `make-bot-ui`, `statechart`, `figure-it-out`, `automate-me`, `typescript-best-practices`) stay on disk and in npm files but are no longer `/skill:` commands or in `/` command discovery.
- Inject an always-on `pstack-skills` section so the model can read hidden skills by name at the package skills root.
- `poteto-help` marks file-only skills and stops promising `/principle-<name>` or `/statechart` commands.

## [0.17.0] - 2026-12-18

- Vendor cursor-team-kit skills cited by pstack: `deslop`, `control-ui`, `control-cli` (A group), plus `verify-this` (referenced by `control-ui`), `loop-on-ci`, `fix-ci`, `get-pr-comments`.
- Restore the `/deslop` and `control-ui` / `control-cli` references in `poteto-mode`, `opening-a-pr`, `autopilot-full`, and `shipping` as Pi skill names.
- Add `THIRD-PARTY-NOTICES.md` with the cursor-team-kit MIT license.

## [0.16.0] - 2026-12-18

- Port pstack to a Pi package: `extensions/`, `skills/`, `prompts/`.
- Add the `pstack` extension: persistent `/poteto-mode`, `/setup-pstack`, injected role table, and `subagent` tool routing (agent resolution, role-to-model resolution, `inherit-parent` handling).
- Port skills from Cursor vocabulary to Pi: `subagent` tool, `AskUserQuestion`, `detached`, `explore` agent, worktree-based isolation, Pi session paths, role names instead of model slugs.
- Add prompt templates `/fix`, `/investigate`, `/ship`.
