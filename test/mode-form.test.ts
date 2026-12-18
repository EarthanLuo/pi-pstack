import assert from "node:assert/strict";
import { test } from "node:test";
import {
	MODE_FORM_FIELDS,
	emptyModeFormValues,
	filledFieldCount,
	formatTaskPrompt,
	isFieldFilled,
} from "../extensions/pstack/src/mode-form.ts";

test("the mode form covers the five prompt fields with goal required", () => {
	assert.deepEqual(
		MODE_FORM_FIELDS.map((field) => field.key),
		["goal", "doneCheck", "proof", "known", "constraints"],
	);
	assert.deepEqual(
		MODE_FORM_FIELDS.filter((field) => field.required).map((field) => field.key),
		["goal"],
	);
});

test("formatTaskPrompt sends the bare goal when only the goal is filled", () => {
	const values = { ...emptyModeFormValues(), goal: "  fix the scroll drift  " };
	assert.equal(formatTaskPrompt(values), "fix the scroll drift");
});

test("formatTaskPrompt labels only the filled fields", () => {
	const values = {
		...emptyModeFormValues(),
		goal: "fix the scroll drift",
		doneCheck: "the drift test passes",
		known: "repro in issue 4812",
		constraints: "repro first",
	};
	assert.equal(
		formatTaskPrompt(values),
		[
			"Goal: fix the scroll drift",
			"Done check: the drift test passes",
			"What I already know: repro in issue 4812",
			"Constraints: repro first",
		].join("\n\n"),
	);
});

test("formatTaskPrompt requires a goal and tracks filled fields", () => {
	const empty = emptyModeFormValues();
	assert.equal(formatTaskPrompt(empty), undefined);
	assert.equal(filledFieldCount(empty), 0);
	assert.equal(isFieldFilled({ ...empty, proof: "  " }, "proof"), false);
	assert.equal(filledFieldCount({ ...empty, goal: "x", proof: "y" }), 2);
});
