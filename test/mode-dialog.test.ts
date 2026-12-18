import assert from "node:assert/strict";
import { test } from "node:test";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { createModeFormDialog } from "../extensions/pstack/src/mode-dialog.ts";
import type { ModeFormValues } from "../extensions/pstack/src/mode-form.ts";

const KEY_SEQUENCES: Record<string, string> = {
	"\t": "tab",
	"\x1b[Z": "shift+tab",
	"\x1b": "escape",
	"\r": "enter",
	"\x1b[A": "up",
	"\x1b[B": "down",
};

class FakeEditor {
	focused = false;
	onSubmit: (text: string) => void = () => {};
	private text = "";
	setText(text: string): void {
		this.text = text;
	}
	getText(): string {
		return this.text;
	}
	render(_width: number): string[] {
		return ["┌───┐", this.text, "└───┘"];
	}
	handleInput(data: string): void {
		if (data === "\x7f") {
			this.text = this.text.slice(0, -1);
			return;
		}
		if (data.length === 1 && data >= " ") this.text += data;
	}
}

const fakePiTui = {
	Editor: FakeEditor,
	Key: {
		escape: "escape",
		tab: "tab",
		enter: "enter",
		up: "up",
		down: "down",
		shift: (key: string) => `shift+${key}`,
	},
	matchesKey(data: string, key: string): boolean {
		return KEY_SEQUENCES[data] === key;
	},
	truncateToWidth: (text: string) => text,
	visibleWidth: (text: string) => text.length,
	wrapTextWithAnsi: (text: string) => text.split("\n"),
};

const fakeTheme = {
	fg: (_color: string, text: string) => text,
	bg: (_color: string, text: string) => text,
	bold: (text: string) => text,
} as unknown as Theme;

const fakeTui = { requestRender: () => {} };
const keybindings = { matches: () => false };

function type(dialog: { handleInput(data: string): void }, text: string): void {
	for (const char of text) dialog.handleInput(char);
}

test("the form walks the five fields and submits the assembled prompt", async () => {
	let result: ModeFormValues | undefined;
	const dialog = await createModeFormDialog(
		fakeTui,
		fakeTheme,
		keybindings,
		(value) => {
			result = value;
		},
		fakePiTui,
	);

	const initial = dialog.render(80).join("\n");
	assert.match(initial, /◆ poteto-mode/);
	assert.match(initial, /0\/5 filled/);
	assert.match(initial, /The goal/);

	type(dialog, "fix the scroll drift");
	dialog.handleInput("\r");
	assert.match(dialog.render(80).join("\n"), /The done check/);
	assert.match(dialog.render(80).join("\n"), /1\/5 filled/);

	type(dialog, "the drift test passes");
	dialog.handleInput("\r");
	dialog.handleInput("\t");
	dialog.handleInput("\t");
	type(dialog, "repro first");
	dialog.handleInput("\r");

	const review = dialog.render(80).join("\n");
	assert.match(review, /Review/);
	assert.match(review, /Start poteto-mode/);
	assert.match(review, /Done check: the drift test passes/);

	dialog.handleInput("\r");
	assert.deepEqual(result, {
		goal: "fix the scroll drift",
		doneCheck: "the drift test passes",
		proof: "",
		known: "",
		constraints: "repro first",
	});
});

test("the form refuses to start without a goal and cancels on escape", async () => {
	let calls = 0;
	let result: ModeFormValues | undefined = { goal: "sentinel", doneCheck: "", proof: "", known: "", constraints: "" };
	const dialog = await createModeFormDialog(
		fakeTui,
		fakeTheme,
		keybindings,
		(value) => {
			calls++;
			result = value;
		},
		fakePiTui,
	);

	dialog.handleInput("\t");
	dialog.handleInput("\t");
	dialog.handleInput("\t");
	dialog.handleInput("\t");
	dialog.handleInput("\t");
	dialog.handleInput("\r");
	assert.equal(calls, 0);
	assert.match(dialog.render(80).join("\n"), /The goal is required/);
	assert.match(dialog.render(80).join("\n"), /The goal/);

	dialog.handleInput("\x1b");
	assert.equal(calls, 1);
	assert.equal(result, undefined);
});
