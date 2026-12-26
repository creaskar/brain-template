// @ts-check

/**
 * A `$2` in the replacement of an expression with one group is written as it is, `$2`, in the text.
 *
 * It is Sonar's S6328, whose own version asks the compiler for types, which Oxlint does not hand to
 * a plugin: this one reads the expression and the replacement when both are written in the call.
 */

/** @param {RegExp} expression */
function readGroups(expression) {
	// With an empty alternative it always matches, and the match lists every group.
	const match = new RegExp(`${expression.source}|`, expression.flags.replace("y", "")).exec("");
	return { count: (match?.length ?? 1) - 1, names: Object.keys(match?.groups ?? {}) };
}

/** @type {import("@oxlint/plugins").Rule} */
const rule = {
	meta: {
		type: "problem",
		docs: { description: "Forbids a replacement that names a group its expression lacks." },
		schema: [],
		messages: { missing: "The expression has no group `{{group}}`: the text would show it as is." },
	},
	create(context) {
		return {
			CallExpression(node) {
				const { callee } = node;
				if (callee.type !== "MemberExpression" || callee.property.type !== "Identifier") return;
				if (!/^replace(All)?$/.test(callee.property.name)) return;
				const [pattern, replacement] = node.arguments;
				if (pattern?.type !== "Literal" || !(pattern.value instanceof RegExp)) return;
				if (replacement?.type !== "Literal" || typeof replacement.value !== "string") return;
				const { count, names } = readGroups(pattern.value);
				// `$$` writes a dollar, so what follows it names no group.
				const references = replacement.value.replaceAll("$$", "").matchAll(/\$(?:(\d)|<([^>]+)>)/g);
				for (const [text, position, name] of references) {
					const exists = name === undefined ? Number(position) <= count : names.includes(name);
					// Without named groups, `$<name>` is plain text on purpose.
					if (exists || (name !== undefined && names.length === 0)) continue;
					context.report({ node: replacement, messageId: "missing", data: { group: text } });
				}
			},
		};
	},
};

export default rule;
