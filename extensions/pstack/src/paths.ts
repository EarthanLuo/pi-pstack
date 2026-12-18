import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

/** Root of the installed pstack package (the folder holding package.json). */
export const PACKAGE_ROOT = path.resolve(here, "..", "..", "..");
export const SKILLS_DIR = path.join(PACKAGE_ROOT, "skills");
export const POTETO_MODE_DIR = path.join(SKILLS_DIR, "poteto-mode");
export const POTETO_MODE_SKILL = path.join(POTETO_MODE_DIR, "SKILL.md");
export const WORKER_RULES = path.join(POTETO_MODE_DIR, "worker.md");
export const COMMENT_SICKO_AGENT = path.join(PACKAGE_ROOT, "agents", "comment-sicko.md");

/** The Pi agent config directory, honoring PI_CODING_AGENT_DIR like Pi itself. */
export function agentDir(env: NodeJS.ProcessEnv = process.env, home: string = os.homedir()): string {
	const override = env.PI_CODING_AGENT_DIR?.trim();
	return override ? path.resolve(override) : path.join(home, ".pi", "agent");
}

export function configPath(env: NodeJS.ProcessEnv = process.env, home: string = os.homedir()): string {
	return path.join(agentDir(env, home), "pstack.json");
}
