---
name: setup-pstack
description: Configure which models pstack uses per role and at what reasoning budget. In Pi, /setup-pstack is an extension command that detects your available models and writes ~/.pi/agent/pstack.json. Use for /setup-pstack, "configure pstack models", "pstack budget", or changing pstack's model choices.
disable-model-invocation: true
---

# Setup pstack

`/setup-pstack` is an extension command in the pstack Pi package. It reads the models the current Pi session can use, asks for a reasoning budget, asks for a model per role, and writes `~/.pi/agent/pstack.json`. The pstack extension reads that file at session start, injects the role table into the system prompt, and resolves role names passed as `model` on `subagent` calls.

Run `/setup-pstack` for the interactive flow. This file documents what it writes and how to do the same by hand when the command is unavailable.

## Roles and defaults

Defaults use the parent model (`inherit-parent`), so pstack works without setup. Configure real models to get cheaper workers or a cross-vendor review panel.

| Role | Default | Used for |
|---|---|---|
| `feature, refactoring` | `inherit-parent` | Feature and Refactoring playbook delegates |
| `bug-fix` | `inherit-parent` | Bug fix playbook delegates |
| `perf-issue` | `inherit-parent` | Perf issue playbook delegates |
| `hillclimb` | `inherit-parent` | Hillclimb playbook delegates |
| `judgment and prose` | `inherit-parent` | Judgment, prose, and generic `poteto-agent` work |
| `swarm workers` | `inherit-parent` | Swarm workers and verification runs (verification always uses this role) |
| `arena runners` | `inherit-parent` | One entry per Arena seat. A list of model references |
| `arena cross-judge pool` | `inherit-parent` | Ordered list. The `arena cross-judge pool` role resolves to the first listed entry from a vendor other than the parent's |
| `interrogate reviewers` | `inherit-parent` | One entry per adversary. A list of model references |

A role value is any of:

- `inherit-parent` or `auto`: the child inherits the parent chat model and thinking level. The extension drops `model` and `thinking` before launch.
- A model reference `provider/model` with an optional `:thinking` suffix, such as `deepseek/deepseek-flash:high`.
- For list roles, an array of those strings.

## Budget

The budget lowers each role's thinking level from its base. Base levels are `xhigh` for the code, `judgment and prose`, and panel roles, and `high` for `swarm workers`.

- `large`: keep the base level.
- `medium`: one step down (`xhigh` to `high`, `high` to `medium`).
- `small`: two steps down (`xhigh` to `medium`, `high` to `low`).

No role runs above `xhigh`. A level at the bottom of the ladder stays there. `inherit-parent` entries are not changed by the budget.

## File shape

`/setup-pstack` writes `~/.pi/agent/pstack.json` (`$PI_CODING_AGENT_DIR/pstack.json` when that variable is set) and overwrites the whole file so re-runs stay idempotent:

```json
{
  "version": 1,
  "budget": "large",
  "roles": {
    "feature, refactoring": { "model": "inherit-parent" },
    "bug-fix": { "model": "inherit-parent" },
    "perf-issue": { "model": "inherit-parent" },
    "hillclimb": { "model": "inherit-parent" },
    "judgment and prose": { "model": "inherit-parent" },
    "swarm workers": { "model": "inherit-parent" },
    "arena runners": [{ "model": "inherit-parent" }],
    "arena cross-judge pool": [{ "model": "inherit-parent" }],
    "interrogate reviewers": [{ "model": "inherit-parent" }]
  }
}
```

A role may also be a bare string (`"bug-fix": "provider/model"`), or an array of references for the list roles. `"model"` accepts an optional `"thinking"` field that overrides the budget-derived level for that role. Delete a role entry to fall back to its default.

## Command flags

- `/setup-pstack`: interactive flow (budget, then each role from the models Pi reports as available).
- `/setup-pstack --show`: print the current roles.
- `/setup-pstack --reset`: overwrite with the defaults above.
- `/setup-pstack --set <role>=<model>[:<thinking>]`: set one role. List roles take comma-separated values.

## Validate and confirm

Every model written must be one Pi reports as available, or `inherit-parent` / `auto`. Never write a model that was not detected. If a model is unavailable, pick another from the available list.

Tell the user the file was written and that it applies to new sessions. Re-running `/setup-pstack` updates it.

## Offer a verification skill (optional)

Check whether the project has a way to drive the real app for proof (a `verify-*` skill, or an existing harness). If not, offer once: "want a project-local verification skill, so agents can drive the app the way a user does and prove changes work? I can generate one with /create-verification-skill." On yes, invoke `/skill:create-verification-skill`. On no, move on without pushing.

## Offer a formal verification skill (optional)

Check whether the project already has a formal verification skill (a project skill that runs a model checker, a proof, or another verifier against the code). If not, offer once: "want a formal verification skill, so agents can prove a key property of your code holds in every case in scope, not only the cases tests reach? I can generate one with /create-formal-verification-skill." On yes, invoke `/skill:create-formal-verification-skill`. On no, move on without pushing.
