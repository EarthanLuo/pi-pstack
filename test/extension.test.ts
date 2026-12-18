import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import pstackExtension from "../extensions/pstack/index.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;

function fakePi() {
	const handlers = new Map<string, Handler[]>();
	const commands = new Map<string, { description: string; handler: (args: string, ctx: unknown) => unknown }>();
	const sent: string[] = [];
	const entries: Array<{ type: string; data?: unknown }> = [];
	const pi = {
		on(name: string, handler: Handler) {
			handlers.set(name, [...(handlers.get(name) ?? []), handler]);
		},
		registerCommand(name: string, options: { description: string; handler: (args: string, ctx: unknown) => unknown }) {
			commands.set(name, options);
		},
		getActiveTools: () => ["read", "bash", "edit", "write", "subagent", "todo", "AskUserQuestion"],
		appendEntry: (type: string, data?: unknown) => entries.push({ type, data }),
		sendUserMessage: (text: string) => sent.push(text),
	};
	return { pi, handlers, commands, sent, entries };
}

function fakeCtx(overrides: Record<string, unknown> = {}) {
	const notices: string[] = [];
	const ctx = {
		hasUI: true,
		mode: "tui",
		ui: {
			notify: (message: string) => notices.push(message),
			custom: async <T>() => undefined as T,
		},
		model: { provider: "deepseek", id: "deepseek-flash" },
		modelRegistry: {
			getAvailable: () => [
				{ provider: "deepseek", id: "deepseek-flash" },
				{ provider: "anthropic", id: "claude-x" },
			],
		},
		sessionManager: { getBranch: () => [] },
		...overrides,
	};
	return { ctx, notices };
}

async function boot() {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pstack-test-"));
	process.env.PI_CODING_AGENT_DIR = dir;
	fs.writeFileSync(
		path.join(dir, "pstack.json"),
		JSON.stringify({
			version: 1,
			budget: "large",
			roles: {
				"bug-fix": { model: "deepseek/deepseek-flash", thinking: "high" },
			},
		}),
	);
	const fake = fakePi();
	pstackExtension(fake.pi as never);
	for (const handler of fake.handlers.get("session_start") ?? []) {
		await handler({}, fakeCtx().ctx);
	}
	return { ...fake, dir };
}

test("extension loads and reports boot diagnostics without throwing", async () => {
	const { handlers } = await boot();
	assert.ok((handlers.get("before_agent_start")?.length ?? 0) > 0);
});

test("before_agent_start injects the role table and poteto-mode when enabled", async () => {
	const { handlers, commands } = await boot();
	const { ctx, notices } = fakeCtx();
	await commands.get("poteto-mode")!.handler("fix the bug", ctx);
	assert.deepEqual(notices, []);

	const event = { systemPromptOptions: { sections: {} as Record<string, string> } };
	for (const handler of handlers.get("before_agent_start") ?? []) await handler(event, ctx);
	assert.match(event.systemPromptOptions.sections["pstack-role-table"] ?? "", /bug-fix: deepseek\/deepseek-flash:high/);
	assert.match(event.systemPromptOptions.sections["pstack-skills"] ?? "", /skills\/<name>\/SKILL\.md/);
	assert.match(event.systemPromptOptions.sections["pstack-mode"] ?? "", /poteto-mode/);

	await commands.get("poteto-mode")!.handler("off", ctx);
	const after = { systemPromptOptions: { sections: {} as Record<string, string> } };
	for (const handler of handlers.get("before_agent_start") ?? []) await handler(after, ctx);
	assert.equal(after.systemPromptOptions.sections["pstack-mode"], undefined);
	assert.ok(after.systemPromptOptions.sections["pstack-role-table"]);
});

test("poteto-mode command sends the task and records session state", async () => {
	const { commands, sent, entries } = await boot();
	const { ctx } = fakeCtx();
	await commands.get("poteto-mode")!.handler("investigate the scroll drift", ctx);
	assert.deepEqual(sent, ["investigate the scroll drift"]);
	assert.deepEqual(entries.at(-1), { type: "pstack-mode", data: { enabled: true } });
});

test("poteto-mode with no args opens the form and sends the filled prompt", async () => {
	const { commands, sent, entries } = await boot();
	const { ctx } = fakeCtx({
		ui: {
			notify: () => {},
			custom: async <T>() =>
				({
					goal: "fix the scroll drift on idle",
					doneCheck: "the drift test passes",
					proof: "",
					known: "repro is in issue 4812",
					constraints: "repro first",
				}) as T,
		},
	});
	await commands.get("poteto-mode")!.handler("", ctx);
	assert.equal(sent.length, 1);
	assert.match(sent[0]!, /^Goal: fix the scroll drift on idle/);
	assert.match(sent[0]!, /Done check: the drift test passes/);
	assert.match(sent[0]!, /What I already know: repro is in issue 4812/);
	assert.match(sent[0]!, /Constraints: repro first/);
	assert.ok(!sent[0]!.includes("Proof"));
	assert.deepEqual(entries.at(-1), { type: "pstack-mode", data: { enabled: true } });
});

test("poteto-mode form cancel leaves mode unchanged", async () => {
	const { commands, sent, entries } = await boot();
	const { ctx, notices } = fakeCtx({
		ui: {
			notify: (message: string) => notices.push(message),
			custom: async <T>() => undefined as T,
		},
	});
	await commands.get("poteto-mode")!.handler("", ctx);
	assert.deepEqual(sent, []);
	assert.deepEqual(entries, []);
	assert.match(notices.at(-1) ?? "", /cancelled/);
});

test("poteto-mode with no args keeps the notify fallback outside the TUI", async () => {
	const { commands, sent, entries } = await boot();
	const { ctx, notices } = fakeCtx({
		hasUI: false,
		ui: { notify: (message: string) => notices.push(message) },
	});
	await commands.get("poteto-mode")!.handler("", ctx);
	assert.deepEqual(sent, []);
	assert.deepEqual(entries.at(-1), { type: "pstack-mode", data: { enabled: true } });
	assert.match(notices.at(-1) ?? "", /Type your task/);
});

test("tool_call rewrites subagent calls in place", async () => {
	const { handlers } = await boot();
	const { ctx, notices } = fakeCtx();
	const input = { agent: "poteto-agent", task: "do it", model: "bug-fix" };
	await handlers.get("tool_call")![0]!({ toolName: "subagent", input }, ctx);
	assert.equal(input.model, "deepseek/deepseek-flash");
	const agent = input.agent as unknown as Record<string, unknown>;
	assert.equal(agent.name, "poteto-agent");
	assert.ok(String(agent.systemPrompt).includes("operator"));
	assert.deepEqual(notices, []);
});

test("setup-pstack --show and --set", async () => {
	const { commands, dir } = await boot();
	const { ctx, notices } = fakeCtx();
	await commands.get("setup-pstack")!.handler("--show", ctx);
	assert.match(notices.at(-1) ?? "", /bug-fix: deepseek\/deepseek-flash:high/);

	await commands.get("setup-pstack")!.handler("--set swarm=deepseek/deepseek-flash:medium", ctx);
	const saved = JSON.parse(fs.readFileSync(path.join(dir, "pstack.json"), "utf8")) as {
		roles: Record<string, unknown>;
	};
	assert.deepEqual(saved.roles["swarm workers"], { model: "deepseek/deepseek-flash", thinking: "medium" });
});

test("setup-pstack --reset writes defaults", async () => {
	const { commands, dir } = await boot();
	const { ctx } = fakeCtx();
	await commands.get("setup-pstack")!.handler("--reset", ctx);
	const saved = JSON.parse(fs.readFileSync(path.join(dir, "pstack.json"), "utf8")) as {
		roles: Record<string, { model: string }>;
	};
	assert.equal(saved.roles["bug-fix"]!.model, "inherit-parent");
});
