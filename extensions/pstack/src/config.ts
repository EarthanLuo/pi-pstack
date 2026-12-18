/** Pure role/model configuration for pstack. No Pi runtime imports so it can be unit-tested. */

export type ThinkingLevel = "off" | "minimal" | "low" | "medium" | "high" | "xhigh";
export const THINKING_LEVELS: readonly ThinkingLevel[] = ["off", "minimal", "low", "medium", "high", "xhigh"];

export const ROLE_NAMES = [
	"feature, refactoring",
	"bug-fix",
	"perf-issue",
	"hillclimb",
	"judgment and prose",
	"swarm workers",
	"arena runners",
	"arena cross-judge pool",
	"interrogate reviewers",
] as const;
export type RoleName = (typeof ROLE_NAMES)[number];

export const LIST_ROLES: readonly RoleName[] = ["arena runners", "arena cross-judge pool", "interrogate reviewers"];

/** Roles a delegated worker keeps on the parent model unless configured otherwise. */
const INHERIT = "inherit-parent" as const;

export interface RoleChoice {
	/** A real `provider/model` reference, or `inherit-parent` / `auto`. */
	model: string;
	/** Explicit thinking override; when absent the budget derives it from the role base. */
	thinking?: ThinkingLevel;
}

export type Budget = "small" | "medium" | "large";

export interface PstackConfig {
	version: 1;
	budget: Budget;
	roles: Record<string, RoleChoice[]>;
}

const BASE_THINKING: Record<string, ThinkingLevel> = {
	"swarm workers": "high",
};

function baseThinking(role: string): ThinkingLevel {
	return BASE_THINKING[role] ?? "xhigh";
}

const BUDGET_STEPS: Record<Budget, number> = { large: 0, medium: 1, small: 2 };

/** Target thinking for a role at a budget, relative to its base level. */
export function budgetThinking(role: string, budget: Budget): ThinkingLevel {
	const index = THINKING_LEVELS.indexOf(baseThinking(role));
	return THINKING_LEVELS[Math.max(0, index - BUDGET_STEPS[budget])]!;
}

export function defaultConfig(budget: Budget = "large"): PstackConfig {
	const roles: Record<string, RoleChoice[]> = {};
	for (const role of ROLE_NAMES) {
		roles[role] = [{ model: INHERIT }];
	}
	return { version: 1, budget, roles };
}

export function isListRole(role: string): boolean {
	return (LIST_ROLES as readonly string[]).includes(role);
}

export function isThinkingLevel(value: unknown): value is ThinkingLevel {
	return typeof value === "string" && (THINKING_LEVELS as readonly string[]).includes(value);
}

const ROLE_ALIASES: Record<string, RoleName> = {
	code: "feature, refactoring",
	feature: "feature, refactoring",
	refactoring: "feature, refactoring",
	"bug fix": "bug-fix",
	"bug-fix": "bug-fix",
	perf: "perf-issue",
	"perf issue": "perf-issue",
	"perf-issue": "perf-issue",
	hillclimb: "hillclimb",
	judgment: "judgment and prose",
	prose: "judgment and prose",
	"judgment and prose": "judgment and prose",
	swarm: "swarm workers",
	"swarm workers": "swarm workers",
	arena: "arena runners",
	"arena runners": "arena runners",
	"cross-judge": "arena cross-judge pool",
	"arena cross-judge pool": "arena cross-judge pool",
	interrogate: "interrogate reviewers",
	"interrogate reviewers": "interrogate reviewers",
	reviewers: "interrogate reviewers",
};

/** Legacy Cursor slugs some skill text may still carry. Mapped to the role that matches their weight. */
const LEGACY_SLUGS: ReadonlyArray<[RegExp, RoleName]> = [
	[/^claude-opus-.*-xhigh/, "judgment and prose"],
	[/^claude-opus-/, "swarm workers"],
	[/^(claude-fable|gemini)-/, "arena runners"],
];

export function canonicalRole(name: string): RoleName | undefined {
	const key = name.trim().toLowerCase().replace(/\s+/g, " ");
	if ((ROLE_NAMES as readonly string[]).includes(key)) return key as RoleName;
	return ROLE_ALIASES[key];
}

export function isInherit(choice: RoleChoice | string | undefined): boolean {
	const model = typeof choice === "string" ? choice : choice?.model;
	return model === undefined || model === "inherit-parent" || model === "auto";
}

/** Parse `provider/model[:thinking]` into parts. Returns undefined when the value is not a model reference. */
export function parseModelRef(value: string): { model: string; thinking?: ThinkingLevel } | undefined {
	const trimmed = value.trim();
	if (!trimmed || trimmed === "inherit-parent" || trimmed === "auto") return undefined;
	const colon = trimmed.lastIndexOf(":");
	if (colon > 0) {
		const suffix = trimmed.slice(colon + 1);
		if (isThinkingLevel(suffix)) {
			const model = trimmed.slice(0, colon);
			return model.includes("/") ? { model, thinking: suffix } : undefined;
		}
	}
	return trimmed.includes("/") ? { model: trimmed } : undefined;
}

function coerceChoice(raw: unknown, role: string, budget: Budget): RoleChoice | undefined {
	if (typeof raw === "string") {
		const text = raw.trim();
		if (!text) return undefined;
		if (text === "inherit-parent" || text === "auto") return { model: "inherit-parent" };
		const ref = parseModelRef(text);
		if (ref) return { model: ref.model, ...(ref.thinking ? { thinking: ref.thinking } : { thinking: budgetThinking(role, budget) }) };
		return { model: text };
	}
	if (raw && typeof raw === "object" && !Array.isArray(raw)) {
		const record = raw as Record<string, unknown>;
		const model = typeof record.model === "string" ? record.model.trim() : "";
		if (!model) return undefined;
		if (model === "inherit-parent" || model === "auto") return { model: "inherit-parent" };
		const thinking = isThinkingLevel(record.thinking) ? record.thinking : budgetThinking(role, budget);
		return { model, thinking };
	}
	return undefined;
}

function coerceRoleValue(raw: unknown, role: string, budget: Budget): RoleChoice[] | undefined {
	const values = Array.isArray(raw) ? raw : [raw];
	const list: RoleChoice[] = [];
	for (const value of values) {
		if (typeof value === "string" && isListRole(role) && value.includes(",")) {
			for (const part of value.split(",")) {
				const choice = coerceChoice(part, role, budget);
				if (choice) list.push(choice);
			}
			continue;
		}
		const choice = coerceChoice(value, role, budget);
		if (choice) list.push(choice);
	}
	return list.length > 0 ? list : undefined;
}

/**
 * Normalize an on-disk config object. Unknown roles are dropped; known roles missing from the
 * file take their default. Returns the config and the roles that were dropped.
 */
export function parseConfig(raw: unknown): { config: PstackConfig; dropped: string[] } {
	const base = defaultConfig();
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { config: base, dropped: [] };
	const record = raw as Record<string, unknown>;
	const budget: Budget = record.budget === "small" || record.budget === "medium" || record.budget === "large" ? record.budget : "large";
	const config = defaultConfig(budget);
	const dropped: string[] = [];
	const roles = record.roles;
	if (roles && typeof roles === "object" && !Array.isArray(roles)) {
		for (const [name, value] of Object.entries(roles as Record<string, unknown>)) {
			const role = canonicalRole(name);
			if (!role) {
				dropped.push(name);
				continue;
			}
			const choices = coerceRoleValue(value, role, budget);
			if (choices) config.roles[role] = choices;
		}
	}
	return { config, dropped };
}

export function serializeConfig(config: PstackConfig): string {
	const roles: Record<string, unknown> = {};
	for (const role of ROLE_NAMES) {
		const choices = config.roles[role] ?? defaultConfig(config.budget).roles[role]!;
		if (isListRole(role)) {
			roles[role] = choices.map((choice) => ({ ...choice }));
		} else {
			const first = choices[0]!;
			roles[role] = { ...first };
		}
	}
	return JSON.stringify({ version: 1, budget: config.budget, roles }, null, 2) + "\n";
}

/** Provider/vendor of a model reference. Claude and Fable count as one vendor. */
export function vendorOf(model: string): string | undefined {
	const trimmed = model.trim().toLowerCase();
	if (!trimmed || trimmed === "inherit-parent" || trimmed === "auto") return undefined;
	if (trimmed.startsWith("claude") || trimmed.startsWith("fable")) return "anthropic";
	if (trimmed.startsWith("gemini")) return "google";
	const slash = trimmed.indexOf("/");
	if (slash > 0) return trimmed.slice(0, slash);
	return undefined;
}

export interface ResolvedModel {
	/** Model reference for the child, or undefined to inherit the parent model. */
	model?: string;
	thinking?: ThinkingLevel;
	/** Set when an input looked like a role but did not match one. */
	unknownRole?: string;
}

function fromChoice(choice: RoleChoice | undefined, role: string, budget: Budget): ResolvedModel {
	if (!choice || isInherit(choice)) return {};
	return { model: choice.model, thinking: choice.thinking ?? budgetThinking(role, budget) };
}

function resolveRoleName(config: PstackConfig, role: RoleName, parentVendor: string | undefined): ResolvedModel {
	const choices = config.roles[role] ?? defaultConfig(config.budget).roles[role]!;
	if (role === "arena cross-judge pool") {
		const real = choices.filter((choice) => !isInherit(choice));
		if (real.length === 0) return {};
		const other = parentVendor ? real.find((choice) => vendorOf(choice.model) !== parentVendor) : undefined;
		return fromChoice(other ?? real[0], role, config.budget);
	}
	return fromChoice(choices[0], role, config.budget);
}

/**
 * Resolve the `model` value a caller passed to `subagent`.
 * Accepts a role name (or alias), a legacy Cursor slug, `inherit-parent` / `auto`, or a
 * literal `provider/model[:thinking]` reference.
 */
export function resolveModelInput(
	config: PstackConfig,
	input: string | undefined,
	parentVendor?: string,
): ResolvedModel {
	if (input === undefined) return {};
	const raw = input.trim();
	if (!raw) return {};
	const lower = raw.toLowerCase();
	if (lower === "inherit-parent" || lower === "auto") return {};
	if (lower in ROLE_ALIASES || (ROLE_NAMES as readonly string[]).includes(lower)) {
		const role = canonicalRole(lower)!;
		return resolveRoleName(config, role, parentVendor);
	}
	for (const [pattern, role] of LEGACY_SLUGS) {
		if (pattern.test(lower)) return resolveRoleName(config, role, parentVendor);
	}
	const ref = parseModelRef(raw);
	if (ref) return { model: ref.model, ...(ref.thinking ? { thinking: ref.thinking } : {}) };
	return { unknownRole: raw };
}

/** Adjust a resolved model's thinking by delta steps (positive raises, negative lowers), capped to the ladder. */
export function shiftThinking(level: ThinkingLevel | undefined, delta: number): ThinkingLevel {
	const current = level ?? "xhigh";
	const index = THINKING_LEVELS.indexOf(current);
	return THINKING_LEVELS[Math.min(THINKING_LEVELS.length - 1, Math.max(0, index + delta))]!;
}

export function formatChoice(choice: RoleChoice): string {
	if (isInherit(choice)) return "inherit-parent";
	return choice.thinking ? `${choice.model}:${choice.thinking}` : choice.model;
}

/** Human/model readable role table injected into the system prompt. */
export function buildRoleTable(config: PstackConfig): string {
	const lines = [
		`# pstack role table (budget: ${config.budget})`,
		"Configured in ~/.pi/agent/pstack.json. To run a delegated task on a role's model and thinking level, pass the role name as `model` on the `subagent` tool call, for example `subagent({ agent: \"poteto-agent\", task: \"...\", model: \"bug-fix\", detached: true })`.",
		"A role set to `inherit-parent` runs on the parent model: `model` and `thinking` are dropped and the child inherits both.",
		"List roles (`arena runners`, `arena cross-judge pool`, `interrogate reviewers`) hold one seat per entry. Pass the literal model references shown for each seat; passing the role name resolves to the first seat (`arena cross-judge pool` resolves to the first seat from a vendor other than the parent's).",
		"A literal `provider/model[:thinking]` reference is accepted as-is. Do not pass legacy Cursor slugs.",
		"",
	];
	for (const role of ROLE_NAMES) {
		const choices = config.roles[role] ?? defaultConfig(config.budget).roles[role]!;
		if (isListRole(role)) {
			lines.push(`- ${role}: ${choices.map(formatChoice).join(", ")}`);
		} else {
			lines.push(`- ${role}: ${formatChoice(choices[0]!)}`);
		}
	}
	return lines.join("\n");
}
