import assert from "node:assert/strict";
import { test } from "node:test";
import { buildAgentDefinitions } from "../extensions/pstack/src/agents.ts";
import { defaultConfig } from "../extensions/pstack/src/config.ts";
import { modeEnabledFromEntries } from "../extensions/pstack/src/mode.ts";
import { rewriteSubagentInput, type SubagentCallInput } from "../extensions/pstack/src/routing.ts";

const agents = buildAgentDefinitions();

test("pstack agent names resolve to inline definitions with worker rules", () => {
	const input: SubagentCallInput = { agent: "poteto-agent", task: "fix it", detached: true };
	const { changed } = rewriteSubagentInput(input, { config: defaultConfig(), agents });
	assert.equal(changed, true);
	const agent = input.agent as Record<string, unknown>;
	assert.equal(agent.name, "poteto-agent");
	assert.ok(String(agent.systemPrompt).includes("The operator is the person this whole run works for"));
	assert.ok(String(agent.systemPrompt).includes("poteto-mode"));
	assert.deepEqual(agent.excludeTools, ["AskUserQuestion", "todo"]);
	assert.equal(input.task, "fix it");
	assert.equal(input.detached, true);
});

test("read-only agents get a read-only tool allowlist", () => {
	for (const name of ["explore", "comment-sicko"]) {
		const input: SubagentCallInput = { agent: name, task: "review" };
		rewriteSubagentInput(input, { config: defaultConfig(), agents });
		const agent = input.agent as Record<string, unknown>;
		assert.equal(agent.readOnly, true, name);
		assert.deepEqual(agent.tools, ["read", "grep", "find", "ls"], name);
	}
});

test("general-purpose aliases resolve", () => {
	const input: SubagentCallInput = { agent: "generalPurpose", task: "x" };
	rewriteSubagentInput(input, { config: defaultConfig(), agents });
	assert.equal((input.agent as Record<string, unknown>).name, "generalPurpose");
});

test("role names resolve to model and thinking; inherit drops both", () => {
	const config = defaultConfig();
	config.roles["bug-fix"] = [{ model: "deepseek/deepseek-flash", thinking: "high" }];

	const fixed: SubagentCallInput = { agent: "poteto-agent", task: "t", model: "bug-fix" };
	rewriteSubagentInput(fixed, { config, agents });
	assert.equal(fixed.model, "deepseek/deepseek-flash");
	assert.equal(fixed.thinking, "high");

	const inherited: SubagentCallInput = { agent: "poteto-agent", task: "t", model: "feature, refactoring", thinking: "low" };
	rewriteSubagentInput(inherited, { config, agents });
	assert.equal(inherited.model, undefined);
	assert.equal(inherited.thinking, undefined);

	const literal: SubagentCallInput = { agent: "generalPurpose", task: "t", model: "openai/gpt-x:medium" };
	rewriteSubagentInput(literal, { config, agents });
	assert.equal(literal.model, "openai/gpt-x");
	assert.equal(literal.thinking, "medium");
});

test("cross-judge pool picks a vendor other than the parent", () => {
	const config = defaultConfig();
	config.roles["arena cross-judge pool"] = [
		{ model: "anthropic/claude-x", thinking: "high" },
		{ model: "deepseek/deepseek-flash", thinking: "high" },
	];
	const input: SubagentCallInput = { agent: "explore", task: "score", model: "arena cross-judge pool" };
	rewriteSubagentInput(input, { config, agents, parentVendor: "anthropic" });
	assert.equal(input.model, "deepseek/deepseek-flash");
});

test("tasks[] items are rewritten individually and unknown roles fall back", () => {
	const config = defaultConfig();
	config.roles["swarm workers"] = [{ model: "deepseek/deepseek-flash", thinking: "medium" }];
	const input: SubagentCallInput = {
		tasks: [
			{ agent: "generalPurpose", task: "a", model: "swarm workers" },
			{ agent: "explore", task: "b", model: "made-up-role" },
		],
	};
	const { changed, notes } = rewriteSubagentInput(input, { config, agents });
	assert.equal(changed, true);
	const [first, second] = input.tasks!;
	assert.equal(first!.model, "deepseek/deepseek-flash");
	assert.equal(first!.thinking, "medium");
	assert.equal((first!.agent as Record<string, unknown>).name, "generalPurpose");
	// explore has no default role, unknown token falls back to inheriting the parent model.
	assert.equal(second!.model, undefined);
	assert.equal((second!.agent as Record<string, unknown>).name, "explore");
	assert.equal(notes.length, 1);
});

test("poteto-agent without a model uses the judgment and prose role", () => {
	const config = defaultConfig();
	config.roles["judgment and prose"] = [{ model: "deepseek/deepseek-flash", thinking: "xhigh" }];
	const input: SubagentCallInput = { agent: "poteto-agent", task: "t" };
	rewriteSubagentInput(input, { config, agents });
	assert.equal(input.model, "deepseek/deepseek-flash");
	assert.equal(input.thinking, "xhigh");
});

test("mode state comes from the last pstack-mode custom entry", () => {
	assert.equal(modeEnabledFromEntries([]), false);
	assert.equal(modeEnabledFromEntries([{ type: "custom", customType: "pstack-mode", data: { enabled: true } }]), true);
	assert.equal(
		modeEnabledFromEntries([
			{ type: "custom", customType: "pstack-mode", data: { enabled: true } },
			{ type: "custom", customType: "other", data: { enabled: false } },
			{ type: "custom", customType: "pstack-mode", data: { enabled: false } },
		]),
		false,
	);
});
