/** Pure model for the `/poteto-mode` prompt form. No Pi runtime imports so it can be unit-tested. */

export interface ModeFormValues {
	goal: string;
	doneCheck: string;
	proof: string;
	known: string;
	constraints: string;
}

export type ModeFormFieldKey = keyof ModeFormValues;

export interface ModeFormField {
	key: ModeFormFieldKey;
	/** Short tab label. */
	header: string;
	/** Field title shown above the editor. */
	label: string;
	/** Guidance from the prompt-writing docs. */
	description: string;
	required?: boolean;
}

export const MODE_FORM_FIELDS: readonly ModeFormField[] = [
	{
		key: "goal",
		header: "Goal",
		label: "The goal",
		description: "Say what's wrong, or what you want.",
		required: true,
	},
	{
		key: "doneCheck",
		header: "Done check",
		label: "The done check",
		description: "It must be able to pass or fail. \"Make it better\" and \"work on it for an hour\" aren't checks.",
	},
	{
		key: "proof",
		header: "Proof",
		label: "The proof you want to see",
		description:
			"Ask for the real command output, a video of the flow, the stored value, or a before-and-after number.",
	},
	{
		key: "known",
		header: "Context",
		label: "What you already know",
		description: "A symptom, a repro step, a log line, or a link saves the agent a search.",
	},
	{
		key: "constraints",
		header: "Constraints",
		label: "The real constraints",
		description:
			"\"repro first\", \"don't change any code yet\", \"zero behavior change\", and \"let me review before proceeding\" each change what the agent does.",
	},
];

export function emptyModeFormValues(): ModeFormValues {
	return { goal: "", doneCheck: "", proof: "", known: "", constraints: "" };
}

export function isFieldFilled(values: ModeFormValues, key: ModeFormFieldKey): boolean {
	return values[key].trim().length > 0;
}

export function filledFieldCount(values: ModeFormValues): number {
	let count = 0;
	for (const field of MODE_FORM_FIELDS) {
		if (isFieldFilled(values, field.key)) count++;
	}
	return count;
}

/**
 * The user message sent to start the task. Only the goal is required; when the
 * other fields are empty the goal is sent alone, matching `/poteto-mode <task>`.
 */
export function formatTaskPrompt(values: ModeFormValues): string | undefined {
	const goal = values.goal.trim();
	if (!goal) return undefined;
	const sections = [`Goal: ${goal}`];
	const add = (label: string, value: string): void => {
		const trimmed = value.trim();
		if (trimmed) sections.push(`${label}: ${trimmed}`);
	};
	add("Done check", values.doneCheck);
	add("Proof you want to see", values.proof);
	add("What I already know", values.known);
	add("Constraints", values.constraints);
	return sections.length === 1 ? goal : sections.join("\n\n");
}
