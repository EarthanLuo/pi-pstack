import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	ROLE_NAMES,
	budgetThinking,
	canonicalRole,
	defaultConfig,
	formatChoice,
	isInherit,
	isListRole,
	parseModelRef,
	type Budget,
	type PstackConfig,
	type RoleChoice,
	type ThinkingLevel,
} from "./config.ts";
import { saveConfig } from "./store.ts";

interface UiLike {
	notify(message: string, level?: "info" | "warning" | "error"): void;
	select?(title: string, options: string[]): Promise<string | undefined>;
	input?(title: string, placeholder?: string): Promise<string | undefined>;
}

interface SetupContext {
	hasUI?: boolean;
	ui: UiLike;
	modelRegistry: { getAvailable(): Array<{ provider?: string; id?: string }> };
}

export interface SetupDeps {
	getConfig(): PstackConfig;
	setConfig(config: PstackConfig): void;
}

const BUDGET_LABELS: Record<Budget, string> = {
	large: "large — xhigh reasoning",
	medium: "medium — high reasoning",
	small: "small — medium reasoning",
};

function availableModels(ctx: SetupContext): string[] {
	const models = ctx.modelRegistry.getAvailable();
	const refs = new Set<string>();
	for (const model of models) {
		if (!model.provider || !model.id) continue;
		refs.add(`${model.provider}/${model.id}`);
	}
	return [...refs].sort();
}

function applyBudget(config: PstackConfig, budget: Budget): void {
	config.budget = budget;
	for (const role of ROLE_NAMES) {
		const choices = config.roles[role];
		if (!choices) continue;
		for (const choice of choices) {
			if (!isInherit(choice)) choice.thinking = budgetThinking(role, budget);
		}
	}
}

function parseValue(role: string, raw: string, budget: Budget): RoleChoice[] | string {
	const parts = isListRole(role) ? raw.split(",").map((part) => part.trim()).filter(Boolean) : [raw.trim()];
	if (parts.length === 0) return `no value for role '${role}'`;
	const choices: RoleChoice[] = [];
	for (const part of parts) {
		if (part === "inherit-parent" || part === "auto") {
			choices.push({ model: "inherit-parent" });
			continue;
		}
		const ref = parseModelRef(part);
		if (!ref) return `'${part}' is not a provider/model reference, inherit-parent, or auto`;
		const thinking: ThinkingLevel = ref.thinking ?? budgetThinking(role, budget);
		choices.push({ model: ref.model, thinking });
	}
	return choices;
}

function summary(config: PstackConfig): string {
	const lines = [`pstack roles (budget: ${config.budget})`];
	for (const role of ROLE_NAMES) {
		const choices = config.roles[role] ?? defaultConfig(config.budget).roles[role]!;
		lines.push(`- ${role}: ${choices.map(formatChoice).join(", ")}`);
	}
	return lines.join("\n");
}

async function interactive(args: string[], ctx: SetupContext, deps: SetupDeps): Promise<void> {
	const { config } = { config: structuredClone(deps.getConfig()) };
	const ui = ctx.ui;

	if (ui.select) {
		const picked = await ui.select("pstack reasoning budget", [
			BUDGET_LABELS.large,
			BUDGET_LABELS.medium,
			BUDGET_LABELS.small,
		]);
		const budget: Budget | undefined =
			picked === BUDGET_LABELS.large ? "large" : picked === BUDGET_LABELS.medium ? "medium" : picked === BUDGET_LABELS.small ? "small" : undefined;
		if (budget) applyBudget(config, budget);
	}

	const models = availableModels(ctx);
	const options = ["inherit-parent", ...models];

	for (const role of ROLE_NAMES) {
		const current = config.roles[role] ?? defaultConfig(config.budget).roles[role]!;
		if (isListRole(role)) {
			if (!ui.input) continue;
			const currentText = current.map(formatChoice).join(", ");
			const entered = await ui.input(
				`${role} (comma-separated model refs, inherit-parent, or auto). Available: ${options.join(", ")}`,
				currentText || "inherit-parent",
			);
			if (entered === undefined) continue;
			if (!entered.trim()) continue;
			const parsed = parseValue(role, entered, config.budget);
			if (typeof parsed === "string") {
				ui.notify(`pstack: ${parsed}; kept ${currentText}`, "warning");
				continue;
			}
			config.roles[role] = parsed;
		} else if (ui.select) {
			const currentLabel = formatChoice(current[0]!);
			const picked = await ui.select(`${role} (current: ${currentLabel})`, options);
			if (picked === undefined) continue;
			if (picked === currentLabel) continue;
			const parsed = parseValue(role, picked, config.budget);
			if (typeof parsed === "string") {
				ui.notify(`pstack: ${parsed}; kept ${currentLabel}`, "warning");
				continue;
			}
			config.roles[role] = parsed;
		}
	}

	const file = saveConfig(config);
	deps.setConfig(config);
	ui.notify(`pstack: wrote ${file}\n${summary(config)}`, "info");
}

/** Register the /setup-pstack extension command. */
export function registerSetupCommand(pi: ExtensionAPI, deps: SetupDeps): void {
	pi.registerCommand("setup-pstack", {
		description: "Configure pstack per-role models and reasoning budget (--show, --reset, --set <role>=<model>[:<thinking>])",
		handler: async (rawArgs, ctx) => {
			const context = ctx as unknown as SetupContext;
			const args = rawArgs.trim();
			const ui = context.ui;

			if (args === "--show" || args === "show") {
				ui.notify(summary(deps.getConfig()), "info");
				return;
			}
			if (args === "--reset" || args === "reset") {
				const config = defaultConfig();
				const file = saveConfig(config);
				deps.setConfig(config);
				ui.notify(`pstack: reset to defaults and wrote ${file}\n${summary(config)}`, "info");
				return;
			}
			if (args.startsWith("--set") || args.startsWith("set ")) {
				const body = args.replace(/^--set\s*/, "").replace(/^set\s*/, "");
				const eq = body.indexOf("=");
				if (eq === -1) {
					ui.notify("pstack: usage: /setup-pstack --set <role>=<model>[:<thinking>] (list roles take comma-separated values)", "error");
					return;
				}
				const role = canonicalRole(body.slice(0, eq));
				if (!role) {
					ui.notify(`pstack: unknown role '${body.slice(0, eq)}'. Roles: ${ROLE_NAMES.join(", ")}`, "error");
					return;
				}
				const config = structuredClone(deps.getConfig());
				const parsed = parseValue(role, body.slice(eq + 1), config.budget);
				if (typeof parsed === "string") {
					ui.notify(`pstack: ${parsed}`, "error");
					return;
				}
				config.roles[role] = parsed;
				const file = saveConfig(config);
				deps.setConfig(config);
				ui.notify(`pstack: set ${role} to ${parsed.map(formatChoice).join(", ")} and wrote ${file}`, "info");
				return;
			}
			if (args && args !== "setup") {
				ui.notify("pstack: usage: /setup-pstack [--show | --reset | --set <role>=<model>[:<thinking>]]", "error");
				return;
			}
			if (!context.hasUI || !context.ui.select) {
				ui.notify(`pstack: interactive setup needs the TUI. Run /setup-pstack --set or edit ~/.pi/agent/pstack.json.\n${summary(deps.getConfig())}`, "warning");
				return;
			}
			await interactive(args ? args.split(/\s+/) : [], context, deps);
		},
	});
}
