// @ts-check

/**
 * The SHAPE of a declared name: camelCase for what runs, PascalCase for types, UPPER_CASE for a
 * module constant. What a function's verb promises no linter sees.
 *
 * A property is left alone: it mirrors someone else's contract (a YAML key, a JSON field, a CLI
 * flag), and whoever defines it decides its shape.
 */

/** @typedef {import("@oxlint/plugins").ESTree.Node} Node */
/** @typedef {"camelCase" | "PascalCase" | "UPPER_CASE"} Shape */
/** @typedef {{ label: string, shapes: Shape[], underscores: 0 | 1 }} NameKind */

/** @type {Record<Shape, (name: string) => boolean>} */
const SHAPE_TESTS = {
	camelCase: (name) => !name.includes("_") && name.startsWith(name.charAt(0).toLowerCase()),
	PascalCase: (name) => !name.includes("_") && name.startsWith(name.charAt(0).toUpperCase()),
	UPPER_CASE: (name) => name === name.toUpperCase() && !/__|^_|_$/.test(name),
};

// `underscores`: how many may lead the name. One says «unused on purpose».
/** @satisfies {Record<string, NameKind>} */
const KINDS = {
	variable: { label: "Variable", shapes: ["camelCase", "UPPER_CASE"], underscores: 1 },
	parameter: { label: "Parameter", shapes: ["camelCase"], underscores: 1 },
	function: { label: "Function", shapes: ["camelCase"], underscores: 1 },
	import: { label: "Import", shapes: ["camelCase", "PascalCase"], underscores: 0 },
	type: { label: "Type", shapes: ["PascalCase"], underscores: 0 },
	enumMember: { label: "Enum member", shapes: ["UPPER_CASE", "PascalCase"], underscores: 0 },
	method: { label: "Method", shapes: ["camelCase"], underscores: 1 },
};

/**
 * Whether the name has one of the shapes of its kind, without the underscores it may start with.
 *
 * @param {string} name
 * @param {NameKind} kind
 */
export function hasNameShape(name, kind) {
	const leading = /^_*/.exec(name)?.[0].length ?? 0;
	if (leading > kind.underscores) return false;
	const bare = name.slice(leading);
	// `_` and `__` alone: a value nobody reads.
	if (bare === "") return true;
	return kind.shapes.some((shape) => SHAPE_TESTS[shape](bare));
}

/**
 * The identifiers a pattern declares: `{ a, b: [c, ...d] }` declares `a`, `c` and `d`.
 *
 * @param {Node | null} pattern
 * @returns {Extract<Node, { type: "Identifier" }>[]}
 */
function listDeclaredNames(pattern) {
	switch (pattern?.type) {
		case "Identifier":
			return [pattern];
		case "ObjectPattern":
			return pattern.properties.flatMap((property) =>
				listDeclaredNames(property.type === "RestElement" ? property.argument : property.value),
			);
		case "ArrayPattern":
			return pattern.elements.flatMap((element) => listDeclaredNames(element));
		case "AssignmentPattern":
			return listDeclaredNames(pattern.left);
		case "RestElement":
			return listDeclaredNames(pattern.argument);
		case "TSParameterProperty":
			return listDeclaredNames(pattern.parameter);
		default:
			return [];
	}
}

/** @type {import("@oxlint/plugins").Rule} */
const rule = {
	meta: {
		type: "suggestion",
		docs: { description: "Requires each declared name to have the shape of its kind." },
		schema: [],
		messages: { shape: "{{label}} name `{{name}}` must be {{shapes}}." },
	},
	create(context) {
		/**
		 * @param {Node | null} node
		 * @param {NameKind} kind
		 */
		function check(node, kind) {
			for (const identifier of listDeclaredNames(node)) {
				if (hasNameShape(identifier.name, kind)) continue;
				context.report({
					node: identifier,
					messageId: "shape",
					data: { label: kind.label, name: identifier.name, shapes: kind.shapes.join(" or ") },
				});
			}
		}

		/** @param {import("@oxlint/plugins").ESTree.Function} node */
		function checkFunction(node) {
			if (node.id) check(node.id, KINDS.function);
			for (const parameter of node.params) check(parameter, KINDS.parameter);
		}

		return {
			VariableDeclarator: (node) => check(node.id, KINDS.variable),
			FunctionDeclaration: checkFunction,
			FunctionExpression: checkFunction,
			TSDeclareFunction: checkFunction,
			ArrowFunctionExpression: (node) => {
				for (const parameter of node.params) check(parameter, KINDS.parameter);
			},
			ImportDefaultSpecifier: (node) => check(node.local, KINDS.import),
			ImportNamespaceSpecifier: (node) => check(node.local, KINDS.import),
			ClassDeclaration: (node) => check(node.id, KINDS.type),
			ClassExpression: (node) => check(node.id, KINDS.type),
			TSInterfaceDeclaration: (node) => check(node.id, KINDS.type),
			TSTypeAliasDeclaration: (node) => check(node.id, KINDS.type),
			TSEnumDeclaration: (node) => check(node.id, KINDS.type),
			TSTypeParameter: (node) => check(node.name, KINDS.type),
			TSEnumMember: (node) => check(node.id, KINDS.enumMember),
			MethodDefinition: (node) => {
				if (!node.computed && node.kind !== "constructor") check(node.key, KINDS.method);
			},
			TSMethodSignature: (node) => {
				if (!node.computed) check(node.key, KINDS.method);
			},
		};
	},
};

export default rule;
