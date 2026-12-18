# Design Philosophy

> **pstack as a Pi package: the workflow lives in skills, the platform obligations live in one small extension, and anything a machine can enforce is never left to prompt obedience.**

## Core principles

### 1. Use Pi's resource taxonomy for what each part really is

Pi has three resource types and each has a job.

- `skills/` carries on-demand instructions with supporting files: the poteto-mode router, its playbooks, the principles, the method skills, and their scripts. Most are `disable-model-invocation: true` and load when named or routed to.
- `extensions/` carries only what needs code or cross-turn state: the persistent mode, model configuration, the role table, and subagent parameter rewriting.
- `prompts/` carries only thin entry points that pin a task to a playbook. If a prompt would need supporting files or on-demand loading, it is a skill, not a prompt.

Do not move instruction text into the extension to make it feel programmatic. Do not move executable obligations into skill text to avoid writing the extension.

### 2. Enforce in structure what prompt text would only request

The port keeps pstack's own `principle-encode-lessons-in-structure`:

- `worker.md` and the `poteto-mode` skill path are inlined into every pstack agent definition, so a delegate cannot drift by skipping a read.
- `AskUserQuestion` and `todo` are removed from child tool lists, so "never block on the human" is a missing tool, not a request.
- `explore` and `comment-sicko` get a read-only tool allowlist instead of being asked not to edit.
- Role names passed as `model` are resolved in `tool_call` before the `subagent` tool sees them; a bad or missing role falls back to inheriting the parent model with a visible notice.
- `inherited-parent` / `auto` strips `model` and `thinking`; the child actually inherits the parent model.

When the model ignores a rule, ask whether the rule was enforceable before adding more wording.

### 3. One source of truth for model choices

- Skills never name a concrete model or Cursor slug. They name a role.
- `~/.pi/agent/pstack.json` (`$PI_CODING_AGENT_DIR/pstack.json` when set) is the only stored configuration.
- The extension injects the current role table into the system prompt, so the leader reads the same values the resolver applies.
- Defaults are `inherit-parent` for every role. pstack works with no config file; configuring models is an explicit opt-in for cost or cross-vendor review panels.
- Never write or trust a model that the session did not report as available.

### 4. Faithful port, minimal surface

- The skills are a copy of upstream pstack with vocabulary changes only: Pi tool names, role names, Pi session paths, worktree-based isolation, and the removal of Cursor-only features.
- Every deliberate difference from the Cursor build is recorded in `docs/harness/pi.md`, so a future sync can diff against it.
- Skill visibility is package-owned: `pi.skills` in `package.json` decides which skills register as `/skill:` commands. Routed-only skills stay on disk and the extension injects the skills root so they remain readable by name.
- Do not re-ship what Pi already has as separate extensions: `subagent`, `todos`, and `ask-user-question` are prerequisites, not code in this package. The pstack extension consumes their tools through events.
- Do not keep a Claude Code adapter or other harness notes; Pi has one harness doc and it is this package's.
- Third-party skill ports keep their upstream text and frontmatter, record the source and license in `THIRD-PARTY-NOTICES.md`, and reference each other by bare skill name.

### 5. Map missing platform features to Pi-native primitives, not shadow infrastructure

When a Cursor feature does not exist in Pi, pick the smallest native equivalent and say so.

- Cloud agents become local git worktrees passed as `cwd`; no scheduler or VM layer is built.
- `/loop` becomes repeated turns with a done check that can pass or fail.
- Custom Modes become a session-scoped `/poteto-mode` command with state stored as a `pstack-mode` custom session entry, restored from the branch on resume.
- Bugbot and Cursor Automations are dropped. The [`cursor-team-kit`](THIRD-PARTY-NOTICES.md) skills pstack refers to (`deslop`, `control-ui`, `control-cli`) plus four related kit skills (`verify-this`, `loop-on-ci`, `fix-ci`, `get-pr-comments`) are ported as plain skills, with the rest of the kit left out.

### 6. Session-native state, external configuration only

- Mode state lives in the session branch, so fork, resume, and branch navigation keep the right state automatically.
- Role configuration is user configuration: one JSON file in the agent directory, written idempotently by `/setup-pstack`.
- No daemon, watcher, timer, or background poller. The package adds no processes.

### 7. Pure logic, thin shell

- `config.ts` and `routing.ts` are pure and unit-tested without Pi.
- `index.ts` only wires events, commands, and the tool-call hook to those pure functions.
- Every package file reads from paths resolved relative to the installed package root, never hard-coded home or Cursor locations.

### 8. Code size and scope must earn their keep

The package is mostly Markdown by design. Every TypeScript file in `extensions/pstack/src/` exists to satisfy one of the enforced obligations above.

## Decision checklist

Before adding anything to this package, ask:

1. Is this instruction text in a skill, code in the extension, or a thin prompt? Does it belong there?
2. Can a tool allowlist, hook, or resolver enforce it instead of asking the model?
3. Does it introduce a second source of truth for models, roles, or mode state?
4. Does it emulate a Cursor feature that Pi lacks instead of using a Pi-native primitive?
5. Does it duplicate a prerequisite extension's job?
6. Is the skill text still diffable against upstream pstack?
7. Is it pure and testable outside a running Pi session?

If a proposal fails these, it does not belong here.

## Non-goals

- Re-implementing the subagent engine, todo list, or the `AskUserQuestion` dialog inside this package (the `/poteto-mode` prompt form is a mode-specific form built on Pi's `ctx.ui.custom`)
- Shipping concrete model slugs, provider names, or Cursor-only frontmatter in skills
- A harness-abstraction layer across Cursor, Claude Code, and Pi
- Cloud agents, automations, or bot-specific triage infrastructure
- Background loops, daemons, or polling processes
- Cost-aware auto-selection of models beyond the role table the user configured
- Rewriting pstack's playbooks or principles beyond what the Pi port requires

## Current mapping

| Principle | Current implementation |
|---|---|
| Resource taxonomy | `package.json` `pi` manifest (`extensions`, `skills`, `prompts`); `extensions/pstack/`, `skills/`, `prompts/` |
| Enforce in structure | `src/agents.ts` inlines `worker.md` and excludes `AskUserQuestion` / `todo`; `src/routing.ts` resolves `model` in `tool_call` |
| One source of truth | `src/config.ts` + `~/.pi/agent/pstack.json`; role table injected at `before_agent_start` |
| Faithful port | `docs/harness/pi.md`; skills ported with vocabulary-only edits |
| Pi-native mapping | worktree `cwd`, repeated turns, `pstack-mode` session entry, rewritten platform references |
| Session-native state | `src/mode.ts` reconstructs from `pstack-mode` custom entries; config lives outside sessions |
| Pure logic, thin shell | tested `config.ts` / `routing.ts`; `index.ts` wires events and commands |
| Prerequisites, not duplication | consumes `subagent`, `todo`, `AskUserQuestion` from the installed Pi extensions |
