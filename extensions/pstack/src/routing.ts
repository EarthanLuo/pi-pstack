import type { PstackConfig, ResolvedModel } from "./config.ts";
import { resolveModelInput } from "./config.ts";
import { defaultRoleForAgent, type AgentDefinition } from "./agents.ts";

/** Shape of the `subagent` tool input we rewrite. Extra fields pass through untouched. */
export interface SubagentCallInput {
	agent?: unknown;
	task?: string;
	tasks?: Array<Record<string, unknown>>;
	model?: string;
	thinking?: string;
	[key: string]: unknown;
}

export interface RoutingDeps {
	config: PstackConfig;
	agents: Record<string, AgentDefinition>;
	parentVendor?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cloneAgent(definition: AgentDefinition): AgentDefinition {
	return {
		name: definition.name,
		description: definition.description,
		systemPrompt: definition.systemPrompt,
		...(definition.tools ? { tools: [...definition.tools] } : {}),
		...(definition.excludeTools ? { excludeTools: [...definition.excludeTools] } : {}),
		...(definition.readOnly ? { readOnly: true } : {}),
		...(definition.inheritProjectContext !== undefined ? { inheritProjectContext: definition.inheritProjectContext } : {}),
	};
}

type Resolved = ResolvedModel;

function applyModel(request: Record<string, unknown>, resolved: Resolved): void {
	if (resolved.model) {
		request.model = resolved.model;
		if (resolved.thinking && request.thinking === undefined) request.thinking = resolved.thinking;
		return;
	}
	// inherit-parent / auto / unknown role: let the child inherit the parent model and thinking.
	delete request.model;
	delete request.thinking;
}

function rewriteRequest(request: Record<string, unknown>, deps: RoutingDeps, notes: string[]): boolean {
	let changed = false;
	const originalAgent = request.agent;

	let agentName: string | undefined;
	if (typeof originalAgent === "string") {
		agentName = originalAgent.trim();
		const definition = deps.agents[agentName] ?? (agentName === "general-purpose" ? deps.agents.generalPurpose : undefined);
		if (definition) {
			request.agent = cloneAgent(definition);
			changed = true;
			agentName = definition.name;
		}
	} else if (isRecord(originalAgent)) {
		agentName = typeof originalAgent.name === "string" ? originalAgent.name : undefined;
	}

	const rawModel = typeof request.model === "string" ? request.model : undefined;
	let resolved: Resolved | undefined;
	if (rawModel !== undefined) {
		resolved = resolveModelInput(deps.config, rawModel, deps.parentVendor);
		if (resolved.unknownRole) {
			// Unknown bare token: if a pstack-owned agent has a default role, use it; otherwise inherit.
			const fallbackRole = agentName ? defaultRoleForAgent(agentName) : undefined;
			notes.push(
				fallbackRole
					? `unknown pstack role or model '${resolved.unknownRole}'; using role '${fallbackRole}'`
					: `unknown pstack role or model '${resolved.unknownRole}'; child inherits the parent model`,
			);
			resolved = fallbackRole ? resolveModelInput(deps.config, fallbackRole, deps.parentVendor) : {};
		}
	} else if (agentName) {
		const defaultRole = defaultRoleForAgent(agentName);
		if (defaultRole) resolved = resolveModelInput(deps.config, defaultRole, deps.parentVendor);
	}

	if (resolved) {
		const beforeModel = request.model;
		const beforeThinking = request.thinking;
		applyModel(request, resolved);
		if (beforeModel !== request.model || beforeThinking !== request.thinking) changed = true;
	}
	return changed;
}

/**
 * Rewrite a `subagent` tool call in place:
 * - resolve pstack agent names (`poteto-agent`, `generalPurpose`, `explore`, `comment-sicko`)
 *   to inline definitions with the operator rules inlined;
 * - resolve role names, legacy slugs, or `inherit-parent` in `model` to real model/thinking pairs.
 * Returns notes about unknown roles for logging.
 */
export function rewriteSubagentInput(input: SubagentCallInput, deps: RoutingDeps): { changed: boolean; notes: string[] } {
	const notes: string[] = [];
	let changed = false;
	if (Array.isArray(input.tasks)) {
		for (const task of input.tasks) {
			if (isRecord(task) && rewriteRequest(task, deps, notes)) changed = true;
		}
	} else if (isRecord(input)) {
		if (rewriteRequest(input, deps, notes)) changed = true;
	}
	return { changed, notes };
}
