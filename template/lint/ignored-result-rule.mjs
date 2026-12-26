// @ts-check

/**
 * `name.trim();` alone does nothing: the method returns the new value and leaves the old one as it
 * was. Whoever wrote it believed it changed it.
 *
 * It is Sonar's S2201, whose own version asks the compiler for types, which Oxlint does not hand to
 * a plugin. Without them, the list holds only the names that nothing uses for something with an
 * effect. `replace` is also a router's, so it counts when its arguments are a text's, and `find`
 * and its like, when they take a function: a database's take an object.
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

const SEARCHES = new Set(["every", "find", "findIndex", "findLast", "findLastIndex", "some"]);

/** @typedef {import("@oxlint/plugins").ESTree.Argument | undefined} Argument */

/** @param {Argument} node */
function isFunction(node) {
	return node?.type === "ArrowFunctionExpression" || node?.type === "FunctionExpression";
}

/**
 * Whether these are the arguments of a text's `replace`: an expression to look for, or a text or a
 * function to put in its place. A router's second argument is an object.
 *
 * @param {readonly Argument[]} args
 */
function isTextReplacement([pattern, replacement]) {
	if (pattern?.type === "Literal" && pattern.value instanceof RegExp) return true;
	if (replacement?.type === "TemplateLiteral" || isFunction(replacement)) return true;
	return replacement?.type === "Literal" && typeof replacement.value === "string";
}

/**
 * @param {string} method
 * @param {readonly Argument[]} args
 */
function hasNoEffect(method, args) {
	if (method === "replace") return isTextReplacement(args);
	if (SEARCHES.has(method)) return isFunction(args[0]);
	return METHODS_WITHOUT_EFFECT.has(method);
}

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
				if (!hasNoEffect(method, expression.arguments)) return;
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
