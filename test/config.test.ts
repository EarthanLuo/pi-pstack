import assert from "node:assert/strict";
import { test } from "node:test";
import {
	ROLE_NAMES,
	budgetThinking,
	buildRoleTable,
	canonicalRole,
	defaultConfig,
	formatChoice,
	isInherit,
	parseConfig,
	parseModelRef,
	resolveModelInput,
	serializeConfig,
	shiftThinking,
	vendorOf,
} from "../extensions/pstack/src/config.ts";
import { configPath } from "../extensions/pstack/src/paths.ts";

test("defaults keep every role on the parent model", () => {
	const config = defaultConfig();
	for (const role of ROLE_NAMES) {
		assert.equal(isInherit(config.roles[role]![0]), true, role);
	}
	assert.equal(config.budget, "large");
});

test("budget lowers thinking from each role base", () => {
	assert.equal(budgetThinking("bug-fix", "large"), "xhigh");
	assert.equal(budgetThinking("bug-fix", "medium"), "high");
	assert.equal(budgetThinking("bug-fix", "small"), "medium");
	assert.equal(budgetThinking("swarm workers", "large"), "high");
	assert.equal(budgetThinking("swarm workers", "medium"), "medium");
	assert.equal(budgetThinking("swarm workers", "small"), "low");
});

test("parseModelRef splits a thinking suffix only on a model reference", () => {
	assert.deepEqual(parseModelRef("deepseek/deepseek-flash:high"), { model: "deepseek/deepseek-flash", thinking: "high" });
	assert.deepEqual(parseModelRef("deepseek/deepseek-flash"), { model: "deepseek/deepseek-flash" });
	assert.equal(parseModelRef("bug-fix"), undefined);
	assert.equal(parseModelRef("inherit-parent"), undefined);
});

test("parseConfig normalizes shapes, applies budget, drops unknown roles", () => {
	const parsed = parseConfig({
		budget: "medium",
		roles: {
			"bug-fix": "deepseek/deepseek-flash",
			"swarm workers": { model: "deepseek/deepseek-flash", thinking: "low" },
			"arena runners": ["anthropic/claude-x", "deepseek/deepseek-flash:high"],
			"arena cross-judge pool": "anthropic/claude-x, google/gemini-y",
			"retired role": "nope",
		},
	});
	assert.deepEqual(parsed.dropped, ["retired role"]);
	assert.equal(parsed.config.budget, "medium");
	assert.deepEqual(parsed.config.roles["bug-fix"], [{ model: "deepseek/deepseek-flash", thinking: "high" }]);
	assert.deepEqual(parsed.config.roles["swarm workers"], [{ model: "deepseek/deepseek-flash", thinking: "low" }]);
	assert.deepEqual(parsed.config.roles["arena runners"], [
		{ model: "anthropic/claude-x", thinking: "high" },
		{ model: "deepseek/deepseek-flash", thinking: "high" },
	]);
	assert.equal(parsed.config.roles["arena cross-judge pool"]!.length, 2);
	assert.equal(isInherit(parsed.config.roles["hillclimb"]![0]), true);
});

test("serialize round-trips through parseConfig", () => {
	const config = defaultConfig("medium");
	config.roles["bug-fix"] = [{ model: "deepseek/deepseek-flash", thinking: "high" }];
	const again = parseConfig(JSON.parse(serializeConfig(config))).config;
	assert.deepEqual(again.budget, "medium");
	assert.deepEqual(again.roles["bug-fix"], [{ model: "deepseek/deepseek-flash", thinking: "high" }]);
	assert.equal(isInherit(again.roles["feature, refactoring"]![0]), true);
});

test("role resolution: role names, aliases, legacy slugs, inherit, literals", () => {
	const config = defaultConfig();
	config.roles["bug-fix"] = [{ model: "deepseek/deepseek-flash", thinking: "high" }];
	config.roles["arena cross-judge pool"] = [
		{ model: "anthropic/claude-x", thinking: "high" },
		{ model: "deepseek/deepseek-flash", thinking: "high" },
	];

	assert.deepEqual(resolveModelInput(config, "bug-fix"), { model: "deepseek/deepseek-flash", thinking: "high" });
	assert.deepEqual(resolveModelInput(config, "bug fix"), { model: "deepseek/deepseek-flash", thinking: "high" });
	assert.deepEqual(resolveModelInput(config, "feature"), {});
	assert.deepEqual(resolveModelInput(config, "inherit-parent"), {});
	assert.deepEqual(resolveModelInput(config, "auto"), {});
	assert.deepEqual(resolveModelInput(config, "google/gemini-y:low"), { model: "google/gemini-y", thinking: "low" });
	assert.deepEqual(resolveModelInput(config, "claude-opus-5-5-xhigh-fast"), {});
	assert.deepEqual(resolveModelInput(config, "arena cross-judge pool", "anthropic"), {
		model: "deepseek/deepseek-flash",
		thinking: "high",
	});
	assert.deepEqual(resolveModelInput(config, "arena cross-judge pool", "deepseek"), {
		model: "anthropic/claude-x",
		thinking: "high",
	});
	assert.deepEqual(resolveModelInput(config, "nonsense-token"), { unknownRole: "nonsense-token" });
});

test("canonicalRole maps aliases and rejects non-roles", () => {
	assert.equal(canonicalRole("swarm"), "swarm workers");
	assert.equal(canonicalRole("cross-judge"), "arena cross-judge pool");
	assert.equal(canonicalRole("bug-fix"), "bug-fix");
	assert.equal(canonicalRole("not a role"), undefined);
});

test("vendor and thinking helpers", () => {
	assert.equal(vendorOf("anthropic/claude-x"), "anthropic");
	assert.equal(vendorOf("deepseek/deepseek-flash"), "deepseek");
	assert.equal(vendorOf("claude-opus-5-5-xhigh-fast"), "anthropic");
	assert.equal(vendorOf("gemini-4-neon-xhigh"), "google");
	assert.equal(vendorOf("inherit-parent"), undefined);
	assert.equal(shiftThinking("high", 1), "xhigh");
	assert.equal(shiftThinking("xhigh", 1), "xhigh");
	assert.equal(shiftThinking("low", -3), "off");
});

test("role table lists every role and the budget", () => {
	const config = defaultConfig("small");
	config.roles["bug-fix"] = [{ model: "deepseek/deepseek-flash", thinking: "high" }];
	const table = buildRoleTable(config);
	assert.match(table, /budget: small/);
	for (const role of ROLE_NAMES) assert.ok(table.includes(`- ${role}:`), role);
	assert.ok(table.includes("bug-fix: deepseek/deepseek-flash:high"));
	assert.equal(formatChoice({ model: "inherit-parent" }), "inherit-parent");
});

test("config path honors PI_CODING_AGENT_DIR", () => {
	assert.equal(configPath({ PI_CODING_AGENT_DIR: "/tmp/agent" }, "/home/x").replace(/\\/g, "/").endsWith("/tmp/agent/pstack.json"), true);
	assert.equal(configPath({}, "/home/x").replace(/\\/g, "/"), "/home/x/.pi/agent/pstack.json");
});
