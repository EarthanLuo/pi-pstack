import * as fs from "node:fs";
import { PACKAGE_ROOT, POTETO_MODE_DIR, POTETO_MODE_SKILL } from "./paths.ts";

export const MODE_ENTRY_TYPE = "pstack-mode";

let cachedSkill: string | undefined;

function readSkill(): string {
	if (cachedSkill === undefined) cachedSkill = fs.readFileSync(POTETO_MODE_SKILL, "utf8").trim();
	return cachedSkill;
}

/** System prompt section injected while persistent poteto-mode is on. */
export function buildModePrompt(): string {
	const skill = readSkill();
	return [
		"## poteto-mode (active)",
		`The pstack poteto-mode router is active for this session. Follow it for every task until the user runs \`/poteto-mode off\`.`,
		`The poteto-mode skill directory is ${POTETO_MODE_DIR}; its playbooks are ${POTETO_MODE_DIR}/playbooks/<title>.md and the bundled skills root is ${PACKAGE_ROOT}/skills.`,
		"When a playbook or skill tells you to read another skill, resolve `<name>` to the `skills/<name>/SKILL.md` file under that root.",
		"If a path in the skill text is relative (such as `playbooks/bug-fix.md`), resolve it against the skill directory above.",
		"",
		skill,
	].join("\n");
}

interface BranchEntry {
	type?: unknown;
	customType?: unknown;
	data?: { enabled?: unknown };
}

/** Reconstruct mode state from the active branch: the last pstack-mode custom entry wins. */
export function modeEnabledFromEntries(entries: readonly unknown[]): boolean {
	let enabled = false;
	for (const raw of entries) {
		const entry = raw as BranchEntry;
		if (!entry || entry.type !== "custom" || entry.customType !== MODE_ENTRY_TYPE) continue;
		if (entry.data && typeof entry.data.enabled === "boolean") enabled = entry.data.enabled;
	}
	return enabled;
}
