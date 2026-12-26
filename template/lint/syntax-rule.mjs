// @ts-check

/**
 * Forbids the syntax its options select, each case as a selector with the message that says what to
 * do instead. Oxlint has no rule of its own for it: each selector is a visitor key of its plugins.
 */

/** @typedef {{ selector: string, message: string }} ForbiddenSyntax */

/** @type {import("@oxlint/plugins").Rule} */
const rule = {
	meta: {
		type: "problem",
		docs: { description: "Forbids the syntax its options select, each with its own message." },
		schema: {
			type: "array",
			minItems: 1,
			items: {
				type: "object",
				properties: { selector: { type: "string" }, message: { type: "string" } },
				required: ["selector", "message"],
				additionalProperties: false,
			},
		},
	},
	create(context) {
		const cases = /** @type {ForbiddenSyntax[]} */ (/** @type {unknown} */ (context.options));
		/** @type {Map<string, string[]>} */
		const messagesBySelector = new Map();
		for (const { selector, message } of cases) {
			messagesBySelector.set(selector, [...(messagesBySelector.get(selector) ?? []), message]);
		}
		return Object.fromEntries(
			[...messagesBySelector].map(([selector, messages]) => [
				selector,
				/** @param {import("@oxlint/plugins").ESTree.Node} node */
				(node) => {
					for (const message of messages) context.report({ node, message });
				},
			]),
		);
	},
};

export default rule;
