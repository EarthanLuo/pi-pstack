# pstack in Pi

pstack ships as a Pi package (`pi install ./pi-pstack` or `pi -e ./pi-pstack`). The package exposes:

- `extensions/pstack/` — the `pstack` extension
- `skills/` — every pstack skill, ported to Pi's tool and path vocabulary
- `prompts/` — thin prompt templates that pin a task to a playbook

## What the extension does

1. **`/poteto-mode [task]` (persistent mode).** Turns the router on for the session, injects the poteto-mode `SKILL.md` into the system prompt every turn, and sends `task` as a user message. In the TUI, `/poteto-mode` with no task opens a form with the five prompt fields (goal, done check, proof you want to see, what you already know, real constraints) using Pi's `ctx.ui.custom`; only the goal is required, and the filled fields become the user message (`Goal: ...` sections, or the bare goal when only that field is filled). Esc cancels without changing the mode state; non-TUI sessions keep the notify fallback. `/poteto-mode off` clears the mode and records the state in a `pstack-mode` custom session entry so a resumed session restores it. The native `/skill:poteto-mode <task>` still works as a one-message load.
2. **`/setup-pstack`.** Enumerates `ctx.modelRegistry.getAvailable()`, asks for a budget and a model per role, and writes `~/.pi/agent/pstack.json` (`$PI_CODING_AGENT_DIR/pstack.json` when set). Flags: `--show`, `--reset`, `--set <role>=<model>[:<thinking>]`.
3. **Role table injection.** At `before_agent_start`, adds a `pstack-role-table` section listing the configured model per role. When the mode is on, adds `pstack-mode` with the skill text.
4. **Subagent routing.** Intercepts `tool_call` for the `subagent` tool:
   - Resolves pstack agent names into inline definitions with `worker.md` inlined, `AskUserQuestion` and `todo` excluded, and read-only tool allowlists for `explore` and `comment-sicko`.
   - Resolves the `model` field: role names (and aliases) map to the configured model and thinking level; `arena cross-judge pool` picks the first entry from a vendor other than the parent's; legacy Cursor slugs map to their nearest role; `inherit-parent` / `auto` drops `model` and `thinking` so the child inherits the parent; a literal `provider/model[:thinking]` passes through.
   - Rewrites `tasks[]` items the same way.

Prerequisite Pi extensions: `subagent` (delegation), `todos` (the todo tool), and `ask-user-question` (`AskUserQuestion`). The extension warns at session start when `subagent` is not active.

## Tool mapping used by the skills

| Cursor vocabulary | Pi vocabulary |
|---|---|
| `Task` tool, `subagent_type` | `subagent` tool, `agent` |
| `Task` with `subagent_type: "poteto-agent"` | `subagent` with `agent: "poteto-agent"` (resolved by the extension) |
| `subagent_type: generalPurpose` | `agent: "generalPurpose"` |
| `readonly: true` | `agent: "explore"` (read-only tools) |
| `run_in_background: true` | `detached: true`, then `subagent_wait` / `subagent_status` / `subagent_steer` / `subagent_stop` |
| `environment: "cloud"` | own git worktree, passed as the child's `cwd` |
| `AskQuestion` | `AskUserQuestion` |
| todolist tool | `todo` |
| model slug, e.g. `claude-opus-5-5-xhigh-fast` | role name passed as `model`, e.g. `bug-fix` |
| `~/.cursor/rules/pstack-models.mdc` | `~/.pi/agent/pstack.json` (role table injected by the extension) |
| `~/.cursor/projects/<slug>/agent-transcripts/` | `~/.pi/agent/sessions/<encoded-cwd>/<timestamp>_<uuid>.jsonl` |
| `/loop` | repeated turns; Pi has no loop command |
| `/deslop`, `control-ui`, `control-cli` | bundled skills **deslop**, **control-ui**, **control-cli** (from cursor-team-kit), invoked as `/skill:deslop`, `/skill:control-ui`, `/skill:control-cli` |
| cursor-team-kit extras | bundled skills **verify-this**, **loop-on-ci**, **fix-ci**, **get-pr-comments**; `ci-watcher` agent, `thermo-nuclear-code-quality-review` agent/skill, `pr-review-canvas`, and `.mdc` rules are not bundled |
| Bugbot, Cursor Automations, cloud agents | not available in Pi; bot review comments are ordinary `gh` review threads |

## Skill visibility

Skill registration is package-owned: `pi.skills` in `package.json` starts from `./skills/*` and excludes the skills that do not need a `/skill:` command. Excluded skills stay on disk and in the published package, so playbooks and the pstack extension can read them directly by absolute path.

Currently hidden from `/skill:` discovery: every `principle-*`, `poteto-mode`, `setup-pstack`, `ketchup-video`, `make-bot-ui`, `statechart`, `figure-it-out`, `automate-me`, and `typescript-best-practices`. The entry points `/poteto-mode` and `/setup-pstack` are extension commands and stay in the command menu.

To expose a hidden skill again, delete its `!skills/<name>` line from `pi.skills` in `package.json`. Exclusion patterns in a package manifest must be written without a leading `./` (for example `!skills/principle-*`, not `!./skills/principle-*`); Pi's manifest matcher compares them against root-relative paths.

At `before_agent_start` the extension adds a `pstack-skills` section naming the skills root, so a skill that names a hidden skill can read `<root>/<name>/SKILL.md` directly. Child sessions created by the subagent extension run with `noSkills` and `noExtensions`, so every pstack agent definition (`poteto-agent`, `generalPurpose`, `explore`, `comment-sicko`) also carries that skills root in its system prompt.

## Role configuration

See `skills/setup-pstack/SKILL.md` for the role list, defaults, budget semantics, and the `pstack.json` shape. Defaults use the parent model (`inherit-parent`) for every role, so pstack runs unconfigured. Configure per-role models with `/setup-pstack` to get cheaper workers or a cross-vendor review panel.

## Differences from the Cursor build

- Model slugs are gone from skill text. Playbooks name a role, and the extension resolves it.
- The `cursor-team-kit` capabilities pstack refers to are bundled as skills: `deslop`, `control-ui`, `control-cli`, plus the kit extras `verify-this`, `loop-on-ci`, `fix-ci`, and `get-pr-comments`. See `THIRD-PARTY-NOTICES.md`. Skill references use the bare skill name or `/skill:<name>`, never the Cursor plugin layout.
- `worker.md` and the `poteto-agent` skill-read instruction are inlined into the agent's system prompt instead of relying on kickoff text.
- `AskUserQuestion` and `todo` are excluded from child tool lists, so a delegate cannot block on the user.
- Panel skills (`arena`, `interrogate`) spawn `agent: "generalPurpose"` with per-seat model references from the exposed role table.
- The `/poteto-mode` prompt form clones the AskUserQuestion layout with `ctx.ui.custom` and `@earendil-works/pi-tui`; it does not call or import the `ask-user-question` extension, which remains a model-facing tool.
- The Claude Code harness doc is not shipped; this file replaces it.
