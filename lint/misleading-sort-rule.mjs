// @ts-check

/**
 * `const sorted = items.sort()` reads as a sorted copy and also reorders `items`, which someone
 * else may be drawing. `toSorted` and `toReversed` return the copy; to reorder in place, the call
 * goes alone in its statement.
 *
 * It is Sonar's S4043, whose own version asks the compiler for types, which Oxlint does not hand to
 * a plugin. A list just built (`[...items].sort()`, `Object.keys(x).sort()`) belongs to nobody else
 * and passes.
 */

/** @typedef {import("@oxlint/plugins").ESTree.Node} Node */

const COPY_METHODS = new Map([
	["sort", "toSorted"],
	["reverse", "toReversed"],
]);

/**
 * Whether the result is used where the reader does not expect the list to change: neither alone in
 * its statement, nor returned, nor assigned back to the same name.
 *
 * @param {Node} call
 * @param {string} list The source text of the list.
 * @param {(node: Node) => string} getText
 */
function isResultUsed(call, list, getText) {
	let parent = call.parent;
	while (parent?.type === "ChainExpression" || parent?.type === "TSNonNullExpression") {
		({ parent } = parent);
	}
	if (!parent || parent.type === "ExpressionStatement" || parent.type === "ReturnStatement") {
		return false;
	}
	return !(parent.type === "AssignmentExpression" && getText(parent.left) === list);
}

/** @type {import("@oxlint/plugins").Rule} */
const rule = {
	meta: {
		type: "problem",
		docs: { description: "Forbids using the result of `sort` or `reverse` on a list in use." },
		schema: [],
		messages: {
			mutates: "`{{method}}` also reorders `{{list}}`: use `{{copy}}`, or sort it on its own line.",
		},
	},
	create(context) {
		return {
			CallExpression(node) {
				const { callee } = node;
				if (callee.type !== "MemberExpression" || callee.computed) return;
				if (callee.property.type !== "Identifier") return;
				const method = callee.property.name;
				const copy = COPY_METHODS.get(method);
				if (!copy) return;
				if (callee.object.type !== "Identifier" && callee.object.type !== "MemberExpression")
					return;
				const list = context.sourceCode.getText(callee.object);
				if (!isResultUsed(node, list, (part) => context.sourceCode.getText(part))) return;
				context.report({ node, messageId: "mutates", data: { method, copy, list } });
			},
		};
	},
};

export default rule;
