import * as fs from "node:fs";
import * as path from "node:path";
import { parseConfig, serializeConfig, type PstackConfig } from "./config.ts";
import { configPath } from "./paths.ts";

export function loadConfig(): { config: PstackConfig; dropped: string[]; error?: string } {
	const file = configPath();
	try {
		const raw = fs.readFileSync(file, "utf8");
		const parsed = parseConfig(JSON.parse(raw) as unknown);
		return { ...parsed, ...(parsed.dropped.length > 0 ? { error: `dropped unknown role(s): ${parsed.dropped.join(", ")}` } : {}) };
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code === "ENOENT") return { config: parseConfig(undefined).config, dropped: [] };
		const message = error instanceof Error ? error.message : String(error);
		return { config: parseConfig(undefined).config, dropped: [], error: `could not read ${file}: ${message}; using defaults` };
	}
}

export function saveConfig(config: PstackConfig): string {
	const file = configPath();
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, serializeConfig(config), "utf8");
	return file;
}
