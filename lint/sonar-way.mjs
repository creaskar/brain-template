// @ts-check
// The rules SonarLint's "Sonar way" profile takes from outside Sonar, keyed by the Sonar key the
// editor shows (`typescript:S7718`), each under the name of its native Oxlint rule. The SonarJS
// plugin only ships Sonar's own. Left out: the React, JSX accessibility and import ones, since there
// is no JSX here and the scripts import by relative path, and what the compiler already checks.
import sonarjs from "eslint-plugin-sonarjs";

/** Sonar key -> Oxlint rule. A key may map to several rules, and a rule to several keys. */
const SONAR_WAY_RULES = /** @type {const} */ ([
	["S107", "max-params"],
	["S108", "no-empty"],
	["S878", "no-sequences"],
	["S1068", "no-unused-private-class-members"],
	["S1143", "no-unsafe-finally"],
	["S1199", "no-lone-blocks"],
	["S1516", "no-multi-str"],
	["S1534", "no-dupe-class-members"],
	["S1656", "no-self-assign"],
	["S1751", "no-unreachable-loop"],
	["S1788", "default-param-last"],
	["S2189", "no-unmodified-loop-condition"],
	["S2430", "new-cap"],
	["S2685", "no-caller"],
	["S2688", "use-isnan"],
	["S2814", "no-redeclare"],
	["S3799", "no-empty-pattern"],
	["S6325", "prefer-regex-literals"],
	["S6509", "no-extra-boolean-cast"],
	["S6523", "no-unsafe-optional-chaining"],
	["S6534", "no-loss-of-precision"],
	["S6535", "no-nonoctal-decimal-escape"],
	["S6535", "no-useless-escape"],
	["S6572", "typescript/prefer-enum-initializers"],
	["S6635", "no-constructor-return"],
	["S6637", "no-extra-bind"],
	["S6638", "no-constant-binary-expression"],
	["S6643", "no-extend-native"],
	["S6644", "no-unneeded-ternary"],
	["S6650", "no-useless-rename"],
	["S6653", "prefer-object-has-own"],
	["S6654", "no-proto"],
	["S6660", "no-lonely-if"],
	["S6661", "prefer-object-spread"],
	["S6676", "no-useless-call"],
	["S6679", "no-self-compare"],
	["S6836", "no-case-declarations"],
	["S7718", "unicorn/catch-error-name"],
	["S7719", "unicorn/consistent-date-clone"],
	["S7720", "unicorn/consistent-empty-array-spread"],
	["S7721", "unicorn/consistent-function-scoping"],
	["S7722", "unicorn/error-message"],
	["S7723", "unicorn/new-for-builtins"],
	["S7724", "unicorn/no-abusive-eslint-disable"],
	["S7725", "unicorn/no-accessor-recursion"],
	["S7726", "unicorn/no-anonymous-default-export"],
	["S7727", "unicorn/no-array-callback-reference"],
	["S7729", "unicorn/no-array-method-this-argument"],
	["S7732", "unicorn/no-instanceof-builtins"],
	["S7733", "unicorn/no-invalid-fetch-options"],
	["S7736", "unicorn/no-negation-in-equality-check"],
	["S7737", "unicorn/no-object-as-default-parameter"],
	["S7738", "unicorn/no-single-promise-in-promise-methods"],
	["S7739", "unicorn/no-thenable"],
	["S7740", "unicorn/no-this-assignment"],
	["S7741", "unicorn/no-typeof-undefined"],
	["S7743", "unicorn/no-unreadable-iife"],
	["S7744", "unicorn/no-useless-fallback-in-spread"],
	["S7745", "unicorn/no-useless-length-check"],
	["S7746", "unicorn/no-useless-promise-resolve-reject"],
	["S7747", "unicorn/no-useless-spread"],
	["S7749", "unicorn/numeric-separators-style"],
	["S7750", "unicorn/prefer-array-find"],
	["S7751", "unicorn/prefer-array-flat"],
	["S7752", "unicorn/prefer-array-flat-map"],
	["S7753", "unicorn/prefer-array-index-of"],
	["S7754", "unicorn/prefer-array-some"],
	["S7756", "unicorn/prefer-blob-reading-methods"],
	["S7757", "unicorn/prefer-class-fields"],
	["S7758", "unicorn/prefer-code-point"],
	["S7759", "unicorn/prefer-date-now"],
	["S7760", "unicorn/prefer-default-parameters"],
	["S7763", "unicorn/prefer-export-from"],
	["S7765", "unicorn/prefer-includes"],
	["S7766", "unicorn/prefer-math-min-max"],
	["S7767", "unicorn/prefer-math-trunc"],
	["S7769", "unicorn/prefer-modern-math-apis"],
	["S7770", "unicorn/prefer-native-coercion-functions"],
	["S7771", "unicorn/prefer-negative-index"],
	["S7772", "unicorn/prefer-node-protocol"],
	["S7773", "unicorn/prefer-number-properties"],
	["S7774", "unicorn/prefer-prototype-methods"],
	["S7776", "unicorn/prefer-set-has"],
	["S7777", "unicorn/prefer-set-size"],
	["S7778", "unicorn/prefer-single-call"],
	["S7780", "unicorn/prefer-string-raw"],
	["S7781", "unicorn/prefer-string-replace-all"],
	["S7783", "unicorn/prefer-string-trim-start-end"],
	["S7784", "unicorn/prefer-structured-clone"],
	["S7785", "unicorn/prefer-top-level-await"],
	["S7786", "unicorn/prefer-type-error"],
	["S7787", "unicorn/require-module-specifiers"],
	["S9381", "promise/no-nesting"],
]);

/**
 * SonarJS's own rules that ask the compiler for types and do nothing without them. Oxlint hands no
 * types to a plugin and does not warn: such a rule reads as on and never fires. So they are off,
 * and each says who does its job. A test of brain-template compares the list with the installed
 * plugin, so an update cannot bring another silent one.
 */
export const SONAR_RULES_WITHOUT_TYPES = /** @type {const} */ ({
	"argument-type": "TypeScript",
	"array-callback-without-return": "array-callback-return",
	deprecation: "typescript/no-deprecated",
	"different-types-comparison": "TypeScript (TS2367)",
	"disabled-resource-integrity": "nobody: no script here writes a page",
	"existing-groups": "repo/no-missing-group",
	"function-return-type": "TypeScript",
	"in-operator-type-error": "TypeScript (TS2638)",
	"index-of-compare-to-positive-number": "repo/no-known-mistake",
	"jsx-no-leaked-render": "nobody: there is no JSX here",
	"new-operator-misuse": "TypeScript (TS7009)",
	"no-alphabetical-sort": "typescript/require-array-sort-compare",
	"no-array-delete": "typescript/no-array-delete",
	"no-associative-arrays": "TypeScript (TS7015)",
	"no-async-constructor": "typescript/no-floating-promises",
	"no-ignored-return": "repo/no-ignored-result",
	"no-in-misuse": "nobody: `in` on a list needs its type, and there is no case",
	"no-incompatible-assertion-types": "nobody: that assertion fails by itself when it runs",
	"no-misleading-array-reverse": "repo/no-misleading-sort",
	"no-redundant-optional": "typescript/no-duplicate-type-constituents",
	"no-selector-parameter": "repo/no-selector-parameter",
	"no-try-promise": "typescript/no-floating-promises",
	"no-undefined-argument": "nobody: a last `undefined` is redundant, not wrong",
	"no-useless-intersection": "typescript/no-redundant-type-constituents",
	"null-dereference": "TypeScript (`strictNullChecks`)",
	"post-message": "nobody: no script here talks to another window",
	"prefer-read-only-props": "nobody: there is no JSX here",
	"prefer-regexp-exec": "typescript/prefer-regexp-exec",
	"reduce-initial-value": "repo/no-known-mistake",
	"synchronous-exception-assertions": "repo/no-known-mistake, for `async` callbacks",
	"unused-named-groups": "nobody: a group nobody reads by name still documents the expression",
});

/**
 * What a selector finds, for `repo/no-known-mistake`: a part of those rules, and the three of Sonar
 * way that Oxlint does not have (`no-undef-init`, `unicorn/no-named-default` and
 * `unicorn/no-unnecessary-polyfills`). Of the other two it lacks, `no-octal` and `no-octal-escape`,
 * nothing is lost: an ES module with one does not parse.
 */
export const KNOWN_MISTAKES = [
	{
		// S6645
		selector:
			"VariableDeclaration[kind='let'] > VariableDeclarator[init.type='Identifier'][init.name='undefined']",
		message: "A `let` starts as `undefined`: drop the initial value.",
	},
	{
		// S7734
		selector: "ImportSpecifier[imported.name='default']",
		message: "Import the default by its own name: `import name from`.",
	},
	{
		// S7742
		selector:
			"ImportDeclaration[source.value=/^core-js|polyfill|^(es6-promise|whatwg-fetch|isomorphic-fetch|object-assign)|^(array|object|promise|string)[.]/]",
		message: "Node already brings it: drop the polyfill.",
	},
	{
		// S2692
		selector:
			"BinaryExpression[operator='>'][left.callee.property.name=/^(indexOf|lastIndexOf)$/][right.value=0]",
		message: "This leaves out the first position, which is 0: use `includes`, or compare with -1.",
	},
	{
		// S6959
		selector: "CallExpression[callee.property.name=/^reduce(Right)?$/][arguments.length=1]",
		message: "`reduce` without an initial value throws on an empty list: pass it.",
	},
	{
		// S9072
		selector:
			"CallExpression[callee.property.name=/^toThrow/]:matches([callee.object.arguments.0.async=true], [callee.object.property.name='not'][callee.object.object.arguments.0.async=true])",
		message: "An `async` callback rejects, it does not throw: `await expect(…).rejects.toThrow()`.",
	},
];

/**
 * The options SonarLint runs each rule with, where they differ from the rule's own: the same rule
 * with other options flags other lines, and the editor and the lint would disagree.
 */
const SONAR_OPTIONS = {
	"max-params": { max: 7 },
	"no-empty": { allowEmptyCatch: true },
	"new-cap": { newIsCap: true, capIsNew: false, properties: false },
	"no-redeclare": { builtinGlobals: false, ignoreDeclarationMerge: true },
	"no-empty-pattern": { allowObjectPatternsAsParameters: true },
	"no-unneeded-ternary": { defaultAssignment: false },
	"unicorn/catch-error-name": {
		ignore: [
			"^(e|ex)$",
			"[eE][xX][cC][eE][pP][tT][iI][oO][nN]$",
			"[eE][rR][rR]$",
			"^_",
			String.raw`^\w\$\d+$`,
			"^[cC][aA][uU][sS][eE]$",
			"^[rR][eE][aA][sS][oO][nN]$",
		],
	},
	"unicorn/consistent-function-scoping": { checkArrowFunctions: false },
	"unicorn/numeric-separators-style": {
		onlyIfContainsSeparator: true,
		number: { minimumDigits: 0, groupLength: 3 },
	},
};

/**
 * The whole Sonar way profile: SonarJS's recommended rules, without the ones that would be silent,
 * and the rules of other linters it adds.
 *
 * @returns {Record<string, "error" | "off" | ["error", unknown]>}
 */
export function buildSonarWayRules() {
	// Only a few rules carry options: read as a record, a missing one is `undefined`, as it is.
	/** @type {Record<string, unknown>} */
	const optionsByRule = SONAR_OPTIONS;
	return {
		...sonarjs.configs.recommended.rules,
		...Object.fromEntries(
			Object.keys(SONAR_RULES_WITHOUT_TYPES).map((rule) => [`sonarjs/${rule}`, "off"]),
		),
		...Object.fromEntries(
			SONAR_WAY_RULES.map(([, rule]) => {
				const options = optionsByRule[rule];
				return [rule, options ? ["error", options] : "error"];
			}),
		),
	};
}
