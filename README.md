# pstack (Pi package)

pstack is a Pi package that turns Pi into a rigorous engineering workflow: pick a playbook, copy its steps into the todo list, delegate to workers with per-role models, verify against the real artifact, and report.

Ported from [cursor/plugins pstack](https://github.com/cursor/plugins/tree/main/pstack) (MIT, Lauren Tan). See [`docs/harness/pi.md`](docs/harness/pi.md) for the Pi mapping.

## Install

```bash
# try it for one invocation
pi -e .                     # run from the package directory

# or install it
pi install ./pi-pstack        # or npm:pstack / git:github.com/<you>/pi-pstack
```

Prerequisite Pi extensions (already present in this agent dir): `subagent`, `todos`, `ask-user-question`.

## Use

```text
/setup-pstack                                  # choose a budget and models per role (writes ~/.pi/agent/pstack.json)
/poteto-mode                                  # TUI form: goal, done check, proof, context, constraints
/poteto-mode fix the scroll drift on idle      # persistent mode + task
/poteto-mode off                               # turn the mode off
/skill:poteto-mode <task>                      # one-message native skill load
```

Prompt templates: `/fix <symptom>`, `/investigate <question>`, `/ship <PRs or branch>`.

Vendored cursor-team-kit skills: `/skill:deslop`, `/skill:control-ui`, `/skill:control-cli`, `/skill:verify-this`, `/skill:loop-on-ci`, `/skill:fix-ci`, `/skill:get-pr-comments`. See `THIRD-PARTY-NOTICES.md`.

`/skill:name` commands are listed for the manual-use skills only. The `principle-*` skills and the routed-only skills (`poteto-mode`, `setup-pstack`, `ketchup-video`, `make-bot-ui`, `statechart`, `figure-it-out`, `automate-me`, `typescript-best-practices`) are excluded from Pi skill discovery by `pi.skills` in `package.json`, while their files stay in the package for playbooks and the extension to read. Change that list in `package.json` to expose or hide a skill.

Skills are available as `/skill:<name>`, for example `/skill:how`, `/skill:why`, `/skill:arena`, `/skill:swarm`, `/skill:interrogate`, `/skill:setup-pstack`. Most are hidden from automatic model selection and load when named or routed to by `poteto-mode`.

## Layout

```text
package.json                  pi manifest: extension, skills, prompts
extensions/pstack/index.ts    /poteto-mode, /setup-pstack, role table, subagent routing
extensions/pstack/src/        config.ts, agents.ts, routing.ts, mode.ts, setup.ts, store.ts, paths.ts
skills/                       poteto-mode + 22 playbooks, 24 principles, method skills, scripts,
                              and vendored cursor-team-kit skills (deslop, control-ui,
                              control-cli, verify-this, loop-on-ci, fix-ci, get-pr-comments)
prompts/                      fix.md, investigate.md, ship.md
agents/comment-sicko.md       persona read by the comment-sicko agent definition
docs/harness/pi.md            Cursor -> Pi mapping
docs/guide/                   the pstack guide (reference)
test/                         unit tests for pure modules (node --experimental-strip-types --test)
```

## Configuration

`~/.pi/agent/pstack.json` holds the per-role model choices and budget:

```json
{
  "version": 1,
  "budget": "large",
  "roles": {
    "bug-fix": { "model": "deepseek/deepseek-flash", "thinking": "high" },
    "swarm workers": { "model": "inherit-parent" },
    "arena runners": [{ "model": "inherit-parent" }]
  }
}
```

Defaults use `inherit-parent`, so pstack works with no file. Role names and semantics: [`skills/setup-pstack/SKILL.md`](skills/setup-pstack/SKILL.md).

## Test

```bash
npm test
```
