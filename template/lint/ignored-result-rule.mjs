// @ts-check

/**
 * `name.trim();` alone does nothing: the method returns the new value and leaves the old one as it
 * was. Whoever wrote it believed it changed it.
 *
 * It is Sonar's S2201, whose own version asks the compiler for types, which Oxlint does not hand to
 * a plugin. Without them, the list holds only the names that no object of the repo uses for
 * something with an effect: `find`, `keys` or `replace` (a router's) are left out.
 */

const METHODS_WITHOUT_EFFECT = new Set([
	"concat",
	"filter",
	"flat",
	"flatMap",
	"includes",
	"indexOf",
	"join",
	"lastIndexOf",
	"map",
	"padEnd",
	"padStart",
	"reduce",
	"repeat",
	"replaceAll",
	"slice",
	"split",
	"startsWith",
	"endsWith",
	"substring",
	"toFixed",
	"toISOString",
	"toLowerCase",
	"toReversed",
	"toSorted",
	"toSpliced",
	"toUpperCase",
	"trim",
	"trimEnd",
	"trimStart",
]);

/** @type {import("@oxlint/plugins").Rule} */
const rule = {
	meta: {
		type: "problem",
		docs: { description: "Forbids dropping the result of a method that only returns one." },
		schema: [],
		messages: {
			ignored: "`{{method}}` changes nothing, it returns the result: use it, or drop the call.",
			map: "The result of `map` is not used: go over the list with `for…of`.",
		},
	},
	create(context) {
		return {
			ExpressionStatement(node) {
				const expression =
					node.expression.type === "ChainExpression" ? node.expression.expression : node.expression;
				if (expression.type !== "CallExpression") return;
				const { callee } = expression;
				if (callee.type !== "MemberExpression" || callee.property.type !== "Identifier") return;
				const method = callee.computed ? "" : callee.property.name;
				if (!METHODS_WITHOUT_EFFECT.has(method)) return;
				context.report({
					node,
					messageId: method === "map" ? "map" : "ignored",
					data: { method },
				});
			},
		};
	},
};

export default rule;
