import type { Theme } from "@earendil-works/pi-coding-agent";
import type { EditorTheme } from "@earendil-works/pi-tui";
import {
	emptyModeFormValues,
	filledFieldCount,
	formatTaskPrompt,
	MODE_FORM_FIELDS,
	type ModeFormField,
	type ModeFormValues,
} from "./mode-form.ts";

type DialogDone = (values: ModeFormValues | undefined) => void;

interface KeybindingsLike {
	matches(data: string, keybinding: string): boolean;
}

interface DialogComponent {
	render(width: number): string[];
	invalidate(): void;
	handleInput(data: string): void;
}

interface PiTuiModule {
	Editor: new (tui: never, theme: EditorTheme) => {
		focused: boolean;
		onSubmit: (text: string) => void;
		setText(text: string): void;
		getText(): string;
		render(width: number): string[];
		handleInput(data: string): void;
	};
	Key: {
		escape: string;
		tab: string;
		enter: string;
		up: string;
		down: string;
		shift(key: string): string;
	};
	matchesKey(data: string, key: string): boolean;
	truncateToWidth(text: string, width: number, ellipsis?: string): string;
	visibleWidth(text: string): number;
	wrapTextWithAnsi(text: string, width: number): string[];
}

function rule(theme: Theme, width: number): string {
	return theme.fg("borderMuted", "─".repeat(Math.max(1, width)));
}

/**
 * AskUserQuestion-style tabbed form for the five prompt fields. The factory is
 * async because pi-tui is imported on demand, keeping the pure form model
 * usable in unit tests without Pi installed.
 */
export async function createModeFormDialog(
	tui: unknown,
	theme: Theme,
	_keybindings: KeybindingsLike,
	done: DialogDone,
	piTui?: unknown,
): Promise<DialogComponent> {
	const { Editor, Key, matchesKey, truncateToWidth, visibleWidth, wrapTextWithAnsi } = (piTui ??
		(await import("@earendil-works/pi-tui"))) as PiTuiModule;

	const editorTheme: EditorTheme = {
		borderColor: (s) => theme.fg("accent", s),
		selectList: {
			selectedPrefix: (t) => theme.fg("accent", t),
			selectedText: (t) => theme.fg("accent", t),
			description: (t) => theme.fg("muted", t),
			scrollInfo: (t) => theme.fg("dim", t),
			noMatch: (t) => theme.fg("warning", t),
		},
	};
	const editor = new Editor(tui as never, editorTheme);
	editor.focused = true;

	const values = emptyModeFormValues();
	const fieldCount = MODE_FORM_FIELDS.length;
	const submitTab = fieldCount;
	const totalTabs = fieldCount + 1;
	let currentTab = 0;
	let submitOption = 0;
	let warning: string | null = null;
	let cachedWidth: number | undefined;
	let cachedLines: string[] | undefined;

	const fieldAt = (tab: number): ModeFormField | undefined => MODE_FORM_FIELDS[tab];

	function refresh(): void {
		cachedWidth = undefined;
		cachedLines = undefined;
		(tui as { requestRender(): void }).requestRender();
	}

	/** Live values including whatever is currently typed in the active field. */
	function snapshot(): ModeFormValues {
		const current = fieldAt(currentTab);
		if (!current) return { ...values };
		return { ...values, [current.key]: editor.getText() };
	}

	function saveCurrentField(): void {
		const field = fieldAt(currentTab);
		if (!field) return;
		values[field.key] = editor.getText();
	}

	function switchTab(tab: number): void {
		saveCurrentField();
		currentTab = ((tab % totalTabs) + totalTabs) % totalTabs;
		submitOption = 0;
		warning = null;
		const field = fieldAt(currentTab);
		editor.setText(field ? values[field.key] : "");
		refresh();
	}

	function commitField(): void {
		const field = fieldAt(currentTab);
		if (!field) return;
		values[field.key] = editor.getText();
		switchTab(currentTab + 1);
	}

	editor.onSubmit = () => commitField();

	function startTask(): void {
		const current = snapshot();
		const prompt = formatTaskPrompt(current);
		if (!prompt) {
			warning = "The goal is required before starting.";
			currentTab = 0;
			submitOption = 0;
			editor.setText(current.goal);
			refresh();
			return;
		}
		done(current);
	}

	function handleInput(data: string): void {
		if (matchesKey(data, Key.tab)) {
			switchTab(currentTab + 1);
			return;
		}
		if (matchesKey(data, Key.shift("tab"))) {
			switchTab(currentTab - 1);
			return;
		}
		if (matchesKey(data, Key.escape)) {
			done(undefined);
			return;
		}

		if (currentTab === submitTab) {
			if (matchesKey(data, Key.up) || data === "k") {
				submitOption = Math.max(0, submitOption - 1);
				warning = null;
				refresh();
				return;
			}
			if (matchesKey(data, Key.down) || data === "j") {
				submitOption = Math.min(1, submitOption + 1);
				warning = null;
				refresh();
				return;
			}
			if (matchesKey(data, Key.enter)) {
				if (submitOption === 1) {
					done(undefined);
					return;
				}
				startTask();
				return;
			}
			return;
		}

		if (matchesKey(data, Key.enter)) {
			commitField();
			return;
		}

		editor.handleInput(data);
		refresh();
	}

	function render(width: number): string[] {
		const renderWidth = Math.max(1, width);
		if (cachedLines && cachedWidth === renderWidth) return cachedLines;
		const lines: string[] = [];
		const addWrapped = (text: string): void => {
			lines.push(...wrapTextWithAnsi(text, renderWidth));
		};

		const current = snapshot();
		const filled = filledFieldCount(current);
		const title = "◆ poteto-mode";
		const progressRaw = `${filled}/${fieldCount} filled`;
		const gap = Math.max(1, renderWidth - visibleWidth(title) - visibleWidth(progressRaw));
		lines.push(
			truncateToWidth(
				`${theme.fg("accent", theme.bold(title))}${" ".repeat(gap)}${theme.fg("muted", progressRaw)}`,
				renderWidth,
				"…",
			),
		);
		lines.push(rule(theme, renderWidth));
		lines.push("");

		const tabs: string[] = [];
		for (let index = 0; index < fieldCount; index++) {
			const field = MODE_FORM_FIELDS[index]!;
			const active = index === currentTab;
			const answered = current[field.key].trim().length > 0;
			const header = truncateToWidth(field.header, 16);
			const text = ` ${answered ? "●" : "○"} ${header} `;
			tabs.push(active ? theme.bg("selectedBg", theme.fg("text", text)) : theme.fg(answered ? "success" : "dim", text));
		}
		const submitActive = currentTab === submitTab;
		const submitText = " ✓ Start ";
		const canStart = current.goal.trim().length > 0;
		tabs.push(
			submitActive
				? theme.bg("selectedBg", theme.fg("text", submitText))
				: theme.fg(canStart ? "success" : "dim", submitText),
		);
		addWrapped(`${theme.fg("dim", "‹")} ${tabs.join(" ")} ${theme.fg("dim", "›")}`);

		if (currentTab === submitTab) {
			lines.push("");
			addWrapped(theme.fg("accent", theme.bold("Review")));
			lines.push("");
			const prompt = formatTaskPrompt(current);
			if (prompt) {
				addWrapped(theme.fg("muted", "The message sent to start the task:"));
				lines.push("");
				addWrapped(theme.fg("text", prompt));
			} else {
				addWrapped(theme.fg("dim", "(the goal is empty)"));
			}
			lines.push("");
			lines.push(rule(theme, renderWidth));
			lines.push("");
			if (warning) {
				addWrapped(theme.fg("warning", `⚠ ${warning}`));
			} else if (!canStart) {
				addWrapped(theme.fg("warning", "⚠ The goal is required before starting."));
			}
			if (warning || !canStart) lines.push("");
			const startSelected = submitOption === 0;
			const cancelSelected = submitOption === 1;
			addWrapped(
				`${startSelected ? theme.fg("accent", "› ") : "  "}${theme.fg(startSelected ? "accent" : "text", "Start poteto-mode")}`,
			);
			addWrapped(
				`${cancelSelected ? theme.fg("accent", "› ") : "  "}${theme.fg(cancelSelected ? "accent" : "text", "Cancel")}`,
			);
			lines.push("");
			addWrapped(theme.fg("dim", "↑/↓ move · Enter confirm · Tab switch · Esc cancel"));
		} else {
			const field = MODE_FORM_FIELDS[currentTab]!;
			lines.push("");
			const required = field.required ? theme.fg("muted", " · required") : theme.fg("muted", " · optional");
			addWrapped(`${theme.fg("accent", "◆ ")}${theme.fg("text", theme.bold(field.label))}${required}`);
			addWrapped(theme.fg("muted", field.description));
			lines.push("");
			for (const line of editor.render(Math.max(1, renderWidth - 2))) lines.push(`  ${line}`);
			lines.push("");
			if (warning) {
				addWrapped(theme.fg("warning", `⚠ ${warning}`));
				lines.push("");
			}
			addWrapped(theme.fg("dim", "Enter next · Shift+Enter newline · Tab switch · Esc cancel"));
		}

		lines.push(rule(theme, renderWidth));
		cachedWidth = renderWidth;
		cachedLines = lines.map((line) => truncateToWidth(line, renderWidth, "…"));
		return cachedLines;
	}

	return {
		render,
		invalidate: () => {
			cachedWidth = undefined;
			cachedLines = undefined;
		},
		handleInput,
	};
}
