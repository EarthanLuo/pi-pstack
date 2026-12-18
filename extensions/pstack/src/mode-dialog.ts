import type { Theme } from "@earendil-works/pi-coding-agent";
import type { EditorTheme } from "@earendil-works/pi-tui";
import { emptyModeFormValues, filledFieldCount, formatTaskPrompt, isFieldFilled, MODE_FORM_FIELDS, type ModeFormValues } from "./mode-form.ts";

type Done = (values: ModeFormValues | undefined) => void;
interface KeybindingsLike { matches(data: string, keybinding: string): boolean; }
type EditorLike = { focused: boolean; onSubmit: (text: string) => void; setText(text: string): void; getText(): string; render(width: number): string[]; handleInput(data: string): void };
interface PiTuiModule {
	Editor: new (tui: never, theme: EditorTheme) => EditorLike;
	Key: { escape: string; tab: string; enter: string; up: string; down: string; shift(key: string): string };
	matchesKey(data: string, key: string): boolean;
	truncateToWidth(text: string, width: number, ellipsis?: string): string;
	visibleWidth(text: string): number;
	wrapTextWithAnsi(text: string, width: number): string[];
}
interface DialogComponent { render(width: number): string[]; invalidate(): void; handleInput(data: string): void; }
type Layout = { rule: string; hint: string[]; submitHint: string[]; fields: Array<{ title: string[]; description: string[] }> };

const HINT = "Enter next · Shift+Enter newline · Tab switch · Esc cancel";
const SUBMIT_HINT = "↑/↓ move · Enter confirm · Tab switch · Esc cancel";

/** AskUserQuestion-style tabbed form for the five prompt fields; pi-tui loads on demand so tests avoid Pi. */
export async function createModeFormDialog(
	tui: unknown, theme: Theme, _keybindings: KeybindingsLike, done: Done, piTui?: unknown,
): Promise<DialogComponent> {
	const { Editor, Key, matchesKey, truncateToWidth, visibleWidth, wrapTextWithAnsi } = (piTui ?? (await import("@earendil-works/pi-tui"))) as PiTuiModule;
	const color = (name: string) => (text: string) => theme.fg(name, text);
	const editor = new Editor(tui as never, {
		borderColor: color("accent"),
		selectList: { selectedPrefix: color("accent"), selectedText: color("accent"), description: color("muted"), scrollInfo: color("dim"), noMatch: color("warning") },
	} as EditorTheme);
	editor.focused = true;
	const values = emptyModeFormValues();
	const fieldCount = MODE_FORM_FIELDS.length, submitTab = fieldCount, totalTabs = fieldCount + 1;
	let currentTab = 0, submitOption = 0, warning: string | null = null, cachedWidth: number | undefined, cachedLines: string[] | undefined;
	const layouts = new Map<number, Layout>();
	const refresh = (): void => { cachedWidth = cachedLines = undefined; (tui as { requestRender(): void }).requestRender(); };
	const layout = (width: number): Layout => {
		const cached = layouts.get(width);
		if (cached) return cached;
		const wrap = (text: string): string[] => wrapTextWithAnsi(text, width);
		const built: Layout = {
			rule: theme.fg("borderMuted", "─".repeat(Math.max(1, width))),
			hint: wrap(theme.fg("dim", HINT)),
			submitHint: wrap(theme.fg("dim", SUBMIT_HINT)),
			fields: MODE_FORM_FIELDS.map((field) => ({
				title: wrap(
					`${theme.fg("accent", "◆ ")}${theme.fg("text", theme.bold(field.label))}${theme.fg("muted", field.required ? " · required" : " · optional")}`,
				),
				description: wrap(theme.fg("muted", field.description)),
			})),
		};
		layouts.set(width, built);
		return built;
	};
	const currentField = () => MODE_FORM_FIELDS[currentTab];
	const syncField = (): void => { const field = currentField(); if (field) values[field.key] = editor.getText(); };
	const switchTab = (tab: number): void => {
		currentTab = ((tab % totalTabs) + totalTabs) % totalTabs;
		submitOption = 0; warning = null;
		const field = currentField();
		editor.setText(field ? values[field.key] : "");
		refresh();
	};
	const startTask = (): void => {
		if (formatTaskPrompt(values)) return done({ ...values });
		warning = "The goal is required before starting."; currentTab = 0; submitOption = 0; editor.setText(values.goal); refresh();
	};
	const move = (delta: number): void => { submitOption = Math.max(0, Math.min(1, submitOption + delta)); warning = null; refresh(); };
	function handleInput(data: string): void {
		const onField = currentTab < fieldCount;
		if (onField && data.length === 1 && data >= " " && data !== "\x7f") { editor.handleInput(data); syncField(); refresh(); return; }
		if (matchesKey(data, Key.tab)) return switchTab(currentTab + 1);
		if (matchesKey(data, Key.shift("tab"))) return switchTab(currentTab - 1);
		if (matchesKey(data, Key.escape)) return done(undefined);
		if (!onField) {
			if (matchesKey(data, Key.up) || data === "k") return move(-1);
			if (matchesKey(data, Key.down) || data === "j") return move(1);
			if (matchesKey(data, Key.enter)) return submitOption === 1 ? done(undefined) : startTask();
			return;
		}
		if (matchesKey(data, Key.enter)) return switchTab(currentTab + 1);
		editor.handleInput(data); syncField(); refresh();
	}
	function render(width: number): string[] {
		const w = Math.max(1, width);
		if (cachedLines && cachedWidth === w) return cachedLines;
		const lines: string[] = [], l = layout(w);
		const wrap = (text: string): void => { lines.push(...wrapTextWithAnsi(text, w)); };
		const title = "◆ poteto-mode", progress = `${filledFieldCount(values)}/${fieldCount} filled`;
		const gap = Math.max(1, w - visibleWidth(title) - visibleWidth(progress));
		lines.push(truncateToWidth(`${theme.fg("accent", theme.bold(title))}${" ".repeat(gap)}${theme.fg("muted", progress)}`, w, "…"), l.rule, "");
		const tabs = MODE_FORM_FIELDS.map((field, index) => {
			const filled = isFieldFilled(values, field.key);
			const text = ` ${filled ? "●" : "○"} ${field.header} `;
			return index === currentTab ? theme.bg("selectedBg", theme.fg("text", text)) : theme.fg(filled ? "success" : "dim", text);
		});
		const canStart = isFieldFilled(values, "goal");
		const submitText = " ✓ Start ";
		tabs.push(
			currentTab === submitTab ? theme.bg("selectedBg", theme.fg("text", submitText)) : theme.fg(canStart ? "success" : "dim", submitText),
		);
		wrap(`${theme.fg("dim", "‹")} ${tabs.join(" ")} ${theme.fg("dim", "›")}`);
		if (currentTab === submitTab) {
			lines.push("", theme.fg("accent", theme.bold("Review")), "");
			const prompt = formatTaskPrompt(values);
			if (prompt) {
				wrap(theme.fg("muted", "The message sent to start the task:"));
				lines.push("");
				wrap(theme.fg("text", prompt));
			} else {
				wrap(theme.fg("dim", "(the goal is empty)"));
			}
			lines.push("", l.rule, "");
			if (warning) wrap(theme.fg("warning", `⚠ ${warning}`));
			else if (!canStart) wrap(theme.fg("warning", "⚠ The goal is required before starting."));
			if (warning || !canStart) lines.push("");
			const row = (selected: boolean, text: string): string => `${selected ? theme.fg("accent", "› ") : "  "}${theme.fg(selected ? "accent" : "text", text)}`;
			wrap(row(submitOption === 0, "Start poteto-mode"));
			wrap(row(submitOption === 1, "Cancel"));
			lines.push("", ...l.submitHint);
		} else {
			const current = l.fields[currentTab]!;
			lines.push("", ...current.title, ...current.description, "");
			for (const line of editor.render(Math.max(1, w - 2))) lines.push(`  ${line}`);
			lines.push("");
			if (warning) {
				wrap(theme.fg("warning", `⚠ ${warning}`));
				lines.push("");
			}
			lines.push(...l.hint);
		}
		lines.push(l.rule);
		cachedWidth = w;
		cachedLines = w < 3 ? lines.map((line) => truncateToWidth(line, w, "…")) : lines;
		return cachedLines;
	}
	return { render, handleInput, invalidate: () => { cachedWidth = cachedLines = undefined; layouts.clear(); } };
}
