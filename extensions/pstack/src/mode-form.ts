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
	header: string;
	label: string;
	description: string;
	required?: boolean;
}

export const MODE_FORM_FIELDS: readonly ModeFormField[] = [
	{ key: "goal", header: "Goal", label: "The goal", description: "Say what's wrong, or what you want.", required: true },
	{ key: "doneCheck", header: "Done check", label: "The done check", description: "It must be able to pass or fail. \"Make it better\" and \"work on it for an hour\" aren't checks." },
	{ key: "proof", header: "Proof", label: "The proof you want to see", description: "Ask for the real command output, a video of the flow, the stored value, or a before-and-after number." },
	{ key: "known", header: "Context", label: "What you already know", description: "A symptom, a repro step, a log line, or a link saves the agent a search." },
	{ key: "constraints", header: "Constraints", label: "The real constraints", description: "\"repro first\", \"don't change any code yet\", \"zero behavior change\", and \"let me review before proceeding\" each change what the agent does." },
];

export const emptyModeFormValues = (): ModeFormValues => ({ goal: "", doneCheck: "", proof: "", known: "", constraints: "" });

export const isFieldFilled = (values: ModeFormValues, key: ModeFormFieldKey): boolean => values[key].trim().length > 0;

export const filledFieldCount = (values: ModeFormValues): number =>
	MODE_FORM_FIELDS.reduce((count, field) => count + (isFieldFilled(values, field.key) ? 1 : 0), 0);

/** The user message sent to start the task; undefined when the required goal is empty. */
export function formatTaskPrompt(values: ModeFormValues): string | undefined {
	const goal = values.goal.trim();
	if (!goal) return undefined;
	const extra = (
		[
			["Done check", values.doneCheck],
			["Proof you want to see", values.proof],
			["What I already know", values.known],
			["Constraints", values.constraints],
		] as const
	)
		.filter(([, value]) => value.trim())
		.map(([label, value]) => `${label}: ${value.trim()}`);
	return extra.length > 0 ? [`Goal: ${goal}`, ...extra].join("\n\n") : goal;
}
