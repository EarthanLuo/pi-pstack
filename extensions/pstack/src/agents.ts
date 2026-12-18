import * as fs from "node:fs";
import * as path from "node:path";
import { COMMENT_SICKO_AGENT, PACKAGE_ROOT, POTETO_MODE_DIR, POTETO_MODE_SKILL, WORKER_RULES } from "./paths.ts";

/** Inline subagent definition accepted by the Pi `subagent` tool. */
export interface AgentDefinition {
	name: string;
	description: string;
	systemPrompt: string;
	tools?: string[];
	excludeTools?: string[];
	readOnly?: boolean;
	inheritProjectContext?: boolean;
}

/** Tools a pstack child must never see: questions belong to the lead, todos to the main session. */
export const CHILD_EXCLUDED_TOOLS = ["AskUserQuestion", "todo"];

/** Read-only tools for explorers and reviewers. */
export const READ_ONLY_TOOLS = ["read", "grep", "find", "ls"];

function readRequired(file: string): string {
	try {
		return fs.readFileSync(file, "utf8").trim();
	} catch {
		throw new Error(`pstack: required package file is missing: ${file}`);
	}
}

function stripFrontmatter(markdown: string): string {
	if (!markdown.startsWith("---")) return markdown;
	const end = markdown.indexOf("\n---", 3);
	if (end === -1) return markdown;
	return markdown.slice(end + 4).trim();
}

/** Child sessions load no skills, so every pstack agent is told where skill files live. */
function skillsRootHint(): string {
	return `pstack skill files live under ${path.join(PACKAGE_ROOT, "skills")}/<name>/SKILL.md, including skills without a /skill: command. Read the file directly when your task or another skill names one.`;
}

/** Build the agent definitions the routing hook resolves by name. */
export function buildAgentDefinitions(): Record<string, AgentDefinition> {
	const workerRules = readRequired(WORKER_RULES);
	const commentSicko = stripFrontmatter(readRequired(COMMENT_SICKO_AGENT));
	const skillPath = POTETO_MODE_SKILL;
	const workerPath = WORKER_RULES;
	const skillDir = POTETO_MODE_DIR;

	const potetoAgent: AgentDefinition = {
		name: "poteto-agent",
		description:
			"pstack delegate for playbook steps. Carries the pstack operator rules and reads the poteto-mode skill before working.",
		systemPrompt: [
			workerRules,
			"",
			"## pstack delegate",
			`The pstack package is at ${PACKAGE_ROOT}. The operator rules above also live at ${workerPath}; the rules in this prompt take precedence.`,
			`Read ${skillPath} in full before any work, including its inline Principles index.`,
			`Bundled skills live under ${path.join(skillDir, "..")}/<name>/SKILL.md, so resolve a skill by name against that directory. Navigate to a leaf principle-* skill whenever you apply that principle.`,
			"The task text states the goal, scope, and the bar for this delegate. That bar is the whole bar.",
		].join("\n"),
		excludeTools: [...CHILD_EXCLUDED_TOOLS],
		inheritProjectContext: false,
	};

	const generalPurpose: AgentDefinition = {
		name: "generalPurpose",
		description: "General-purpose delegated worker with full tool access and the pstack operator rules.",
		systemPrompt: [
			workerRules,
			"",
			"## Delegate",
			"The task text is your complete brief. Do the work it names, verify against the real artifact, and report results with `PASS`, `ISSUES`, or `BLOCKED` plus evidence when the brief asks for a verdict.",
			skillsRootHint(),
		].join("\n"),
		excludeTools: [...CHILD_EXCLUDED_TOOLS],
		inheritProjectContext: false,
	};

	const explore: AgentDefinition = {
		name: "explore",
		description: "Read-only explorer or judge. Never edits files or runs mutating commands.",
		systemPrompt: [
			workerRules,
			"",
			"## Read-only delegate",
			"You have read-only tools. Explore and report; do not edit files or ask the user questions. Judge only what you can cite from the files you read.",
			skillsRootHint(),
		].join("\n"),
		tools: [...READ_ONLY_TOOLS],
		excludeTools: [...CHILD_EXCLUDED_TOOLS],
		readOnly: true,
		inheritProjectContext: false,
	};

	const commentSickoAgent: AgentDefinition = {
		name: "comment-sicko",
		description: "Read-only comment reviewer that reports deletions and MUST KILL reshape targets. Never edits code.",
		systemPrompt: [workerRules, "", commentSicko, skillsRootHint()].join("\n"),
		tools: [...READ_ONLY_TOOLS],
		excludeTools: [...CHILD_EXCLUDED_TOOLS],
		readOnly: true,
		inheritProjectContext: false,
	};

	return {
		"poteto-agent": potetoAgent,
		generalPurpose,
		"general-purpose": generalPurpose,
		explore,
		"comment-sicko": commentSickoAgent,
	};
}

/** Role applied to a pstack-owned agent when the caller passes no `model`. */
export function defaultRoleForAgent(agentName: string): string | undefined {
	if (agentName === "poteto-agent" || agentName === "comment-sicko" || agentName === "explore") return "judgment and prose";
	return undefined;
}
