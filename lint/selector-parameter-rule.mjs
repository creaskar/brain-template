// @ts-check

/**
 * A function that is only an `if` on a boolean parameter is two functions: `save(true)` does not
 * say at the call which of the two runs.
 *
 * It is Sonar's S2301, whose own version asks the compiler for types, which Oxlint does not hand to
 * a plugin: this one reads the `boolean` written in the parameter, or its default. A callback takes
 * the parameters its caller gives, so it is left alone.
 */

/** @typedef {import("@oxlint/plugins").ESTree.Node} Node */
/** @typedef {import("@oxlint/plugins").ESTree.Expression} Expression */
/** @typedef {import("@oxlint/plugins").ESTree.Function} FunctionNode */
/** @typedef {import("@oxlint/plugins").ESTree.ArrowFunctionExpression} ArrowFunction */

const EFFECTS = new Set([
	"AssignmentExpression",
	"AwaitExpression",
	"CallExpression",
	"NewExpression",
	"UpdateExpression",
]);

/** @param {FunctionNode | ArrowFunction} node */
function listBooleanParameters(node) {
	return node.params.flatMap((parameter) => {
		const target = parameter.type === "AssignmentPattern" ? parameter.left : parameter;
		if (target.type !== "Identifier") return [];
		const isBoolean =
			target.typeAnnotation?.typeAnnotation.type === "TSBooleanKeyword" ||
			(parameter.type === "AssignmentPattern" &&
				parameter.right.type === "Literal" &&
				typeof parameter.right.value === "boolean");
		return isBoolean ? [target.name] : [];
	});
}

/**
 * The condition that splits the whole function in two, if its body is nothing else.
 *
 * @param {FunctionNode | ArrowFunction} node
 * @returns {Expression | null}
 */
function findSplitCondition(node) {
	if (node.body?.type !== "BlockStatement" || node.body.body.length !== 1) return null;
	const [statement] = node.body.body;
	if (statement?.type === "IfStatement") return statement.alternate ? statement.test : null;
	let value = null;
	if (statement?.type === "ReturnStatement") value = statement.argument;
	if (statement?.type === "ExpressionStatement") value = statement.expression;
	// Between two plain values it is a translation (`isOn ? "Yes" : "No"`), not two actions.
	if (value?.type !== "ConditionalExpression") return null;
	return EFFECTS.has(value.consequent.type) || EFFECTS.has(value.alternate.type)
		? value.test
		: null;
}

/** @param {FunctionNode | ArrowFunction} node */
function isCallback(node) {
	const { parent } = node;
	if (parent.type === "JSXExpressionContainer") return true;
	if (parent.type === "CallExpression") return parent.callee !== node;
	return (
		parent.type === "Property" &&
		parent.key.type === "Identifier" &&
		/^on[A-Z]/.test(parent.key.name)
	);
}

/** @type {import("@oxlint/plugins").Rule} */
const rule = {
	meta: {
		type: "suggestion",
		docs: { description: "Forbids a boolean parameter that picks which of two functions runs." },
		schema: [],
		messages: { selector: "`{{name}}` picks which action runs: write one function per action." },
	},
	create(context) {
		/** @param {FunctionNode | ArrowFunction} node */
		function readFunction(node) {
			const test = isCallback(node) ? null : findSplitCondition(node);
			if (!test) return;
			const words = new Set(context.sourceCode.getText(test).match(/(?<![.\w$])[\w$]+/g));
			const name = listBooleanParameters(node).find((parameter) => words.has(parameter));
			if (name) context.report({ node: test, messageId: "selector", data: { name } });
		}
		return {
			FunctionDeclaration: readFunction,
			FunctionExpression: readFunction,
			ArrowFunctionExpression: readFunction,
		};
	},
};

export default rule;
