import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { buildAgentDefinitions } from "./src/agents.ts";
import { buildRoleTable, vendorOf, type PstackConfig } from "./src/config.ts";
import { MODE_ENTRY_TYPE, buildModePrompt, modeEnabledFromEntries } from "./src/mode.ts";
import { formatTaskPrompt, type ModeFormValues } from "./src/mode-form.ts";
import { SKILLS_DIR } from "./src/paths.ts";
import { rewriteSubagentInput, type SubagentCallInput } from "./src/routing.ts";
import { registerSetupCommand } from "./src/setup.ts";
import { loadConfig } from "./src/store.ts";

type CustomDialogFactory<T> = (
	tui: unknown,
	theme: never,
	keybindings: never,
	done: (value: T) => void,
) => unknown | Promise<unknown>;

interface CommandContextLike {
	hasUI?: boolean;
	mode?: string;
	ui: {
		notify(message: string, level?: "info" | "warning" | "error"): void;
		custom?: <T>(factory: CustomDialogFactory<T>) => Promise<T>;
	};
	sessionManager: { getBranch(): unknown[] };
}

/** Prerequisite tools pstack routes through when other Pi extensions provide them. */
const EXPECTED_TOOLS = ["subagent", "todo", "AskUserQuestion"] as const;

/** Always-on hint so routed-only skills (hidden from /skill: commands) stay readable by name. */
function skillsSection(): string {
	return [
		"## pstack skill files",
		"Not every pstack skill is registered as a /skill command. Every pstack skill file lives under " + SKILLS_DIR + "/<name>/SKILL.md.",
		"When a pstack skill, playbook, or principle names another skill (for example \"the **architect** skill\" or \"the **principle-prove-it-works** skill\") and no /skill command exists for it, read that file directly at the path above.",
	].join("\n");
}

export default function pstackExtension(pi: ExtensionAPI): void {
	const agents = buildAgentDefinitions();

	let loaded = loadConfig();
	let config: PstackConfig = loaded.config;
	let modeEnabled = false;

	const notifyWarnings = (ctx: CommandContextLike | undefined): void => {
		if (!ctx?.hasUI) return;
		if (loaded.error) ctx.ui.notify(`pstack config: ${loaded.error}`, "warning");
	};

	const reconstructMode = (ctx: { sessionManager?: { getBranch?: () => unknown[] } } | undefined): void => {
		try {
			const entries = ctx?.sessionManager?.getBranch?.() ?? [];
			modeEnabled = modeEnabledFromEntries(entries);
		} catch {
			// Keep the in-memory mode state when the session manager is unavailable.
		}
	};

	pi.on("session_start", async (_event, ctx) => {
		loaded = loadConfig();
		config = loaded.config;
		reconstructMode(ctx);
		const context = ctx as unknown as CommandContextLike;
		notifyWarnings(context);
		if (context.hasUI) {
			const active = new Set(pi.getActiveTools());
			const missing = EXPECTED_TOOLS.filter((tool) => !active.has(tool));
			if (missing.length > 0 && missing.includes("subagent")) {
				ctx.ui.notify(`pstack: the 'subagent' tool is not active; delegation and role routing need the subagent extension.`, "warning");
			}
		}
	});

	pi.on("session_tree", async (_event, ctx) => reconstructMode(ctx));
	pi.on("session_compact", async (_event, ctx) => reconstructMode(ctx));

	pi.on("before_agent_start", async (event, _ctx) => {
		const options = (event as { systemPromptOptions?: { sections?: Record<string, string> } }).systemPromptOptions;
		if (!options) return;
		options.sections = options.sections ?? {};
		options.sections["pstack-skills"] = skillsSection();
		options.sections["pstack-role-table"] = buildRoleTable(config);
		if (modeEnabled) {
			options.sections["pstack-mode"] = buildModePrompt();
		} else {
			delete options.sections["pstack-mode"];
		}
	});

	pi.on("tool_call", async (event, ctx) => {
		if (event.toolName !== "subagent") return;
		const input = (event as unknown as { input: SubagentCallInput }).input;
		if (!input || typeof input !== "object") return;
		const model = (ctx as unknown as { model?: { provider?: string; id?: string } }).model;
		const parentVendor = model?.provider ? vendorOf(`${model.provider}/${model.id ?? "unknown"}`) ?? model.provider : undefined;
		const { notes } = rewriteSubagentInput(input, { config, agents, parentVendor });
		if (notes.length > 0 && ctx.hasUI) {
			ctx.ui.notify(`pstack: ${notes.join("; ")}`, "warning");
		}
	});

	pi.registerCommand("poteto-mode", {
		description: "Turn persistent pstack poteto-mode on and run a task (/poteto-mode <task>), or turn it off (/poteto-mode off)",
		handler: async (rawArgs, ctx) => {
			const args = rawArgs.trim();
			const context = ctx as unknown as CommandContextLike;
			if (args === "off" || args === "stop") {
				modeEnabled = false;
				pi.appendEntry(MODE_ENTRY_TYPE, { enabled: false });
				context.ui.notify("poteto-mode off", "info");
				return;
			}
			if (args === "on") {
				modeEnabled = true;
				pi.appendEntry(MODE_ENTRY_TYPE, { enabled: true });
				context.ui.notify("poteto-mode on. Send a task.", "info");
				return;
			}
			if (!args) {
				const custom = context.ui.custom;
				if (context.hasUI && context.mode === "tui" && typeof custom === "function") {
					const { createModeFormDialog } = await import("./src/mode-dialog.ts");
					const values = await custom<ModeFormValues | undefined>((tui, theme, keybindings, done) =>
						createModeFormDialog(tui, theme, keybindings, done),
					);
					if (!values) {
						context.ui.notify("poteto-mode cancelled", "info");
						return;
					}
					const prompt = formatTaskPrompt(values);
					if (!prompt) {
						context.ui.notify("poteto-mode cancelled: the goal is required", "warning");
						return;
					}
					if (!modeEnabled) {
						modeEnabled = true;
						pi.appendEntry(MODE_ENTRY_TYPE, { enabled: true });
					}
					pi.sendUserMessage(prompt);
					return;
				}
				if (!modeEnabled) {
					modeEnabled = true;
					pi.appendEntry(MODE_ENTRY_TYPE, { enabled: true });
				}
				context.ui.notify("poteto-mode on. Type your task, or /poteto-mode <task>. Turn it off with /poteto-mode off.", "info");
				return;
			}
			if (!modeEnabled) {
				modeEnabled = true;
				pi.appendEntry(MODE_ENTRY_TYPE, { enabled: true });
			}
			pi.sendUserMessage(args);
		},
	});

	registerSetupCommand(pi, {
		getConfig: () => config,
		setConfig: (next) => {
			config = next;
		},
	});
}
