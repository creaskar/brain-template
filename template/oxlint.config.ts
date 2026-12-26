/**
 * The code lint of this template's own scripts and tests, and of the scripts every brain receives:
 * the file is the same in the root and in `template/`, and a test keeps it so.
 *
 * Oxlint is the only linter. It holds the strict and stylistic rules for TypeScript, SonarJS with
 * its whole recommended profile, the rules SonarLint's "Sonar way" profile takes from other
 * linters, and the ones of `lint/`, so the editor and `pnpm lint` say the same. Formatting is
 * Prettier's: no rule here is about spaces or quotes.
 */
import { defineConfig } from "oxlint";
import { buildSonarWayRules, KNOWN_MISTAKES } from "./lint/sonar-way.mjs";

/** The strict and stylistic rules that read one file at a time. */
const FILE_RULES = [
	"array-callback-return",
	"no-array-constructor",
	"no-empty-function",
	"no-unused-expressions",
	"no-useless-constructor",
	"no-var",
	"prefer-const",
	"prefer-rest-params",
	"prefer-spread",
	"import/no-duplicates",
	"typescript/adjacent-overload-signatures",
	"typescript/array-type",
	"typescript/ban-tslint-comment",
	"typescript/class-literal-property-style",
	"typescript/consistent-generic-constructors",
	"typescript/consistent-indexed-object-style",
	"typescript/consistent-type-assertions",
	"typescript/consistent-type-definitions",
	"typescript/no-confusing-non-null-assertion",
	"typescript/no-duplicate-enum-values",
	"typescript/no-dynamic-delete",
	"typescript/no-empty-object-type",
	"typescript/no-explicit-any",
	"typescript/no-extra-non-null-assertion",
	"typescript/no-extraneous-class",
	"typescript/no-inferrable-types",
	"typescript/no-invalid-void-type",
	"typescript/no-misused-new",
	"typescript/no-namespace",
	"typescript/no-non-null-asserted-nullish-coalescing",
	"typescript/no-non-null-asserted-optional-chain",
	"typescript/no-non-null-assertion",
	"typescript/no-require-imports",
	"typescript/no-this-alias",
	"typescript/no-unnecessary-type-constraint",
	"typescript/no-unsafe-declaration-merging",
	"typescript/no-unsafe-function-type",
	"typescript/no-wrapper-object-types",
	"typescript/prefer-as-const",
	"typescript/prefer-for-of",
	"typescript/prefer-function-type",
	"typescript/prefer-literal-enum-member",
	"typescript/prefer-namespace-keyword",
	"typescript/triple-slash-reference",
	"typescript/unified-signatures",
	// The scripts run on Node 24 as ES modules: `import.meta.dirname` is the file's folder, and
	// rebuilding it with `fileURLToPath` says the same thing a second way.
	"unicorn/prefer-import-meta-properties",
];

/** The strict and stylistic rules that ask the compiler for types, with each file's tsconfig. */
const TYPE_AWARE_RULES = [
	"typescript/await-thenable",
	"typescript/dot-notation",
	"typescript/no-array-delete",
	"typescript/no-base-to-string",
	"typescript/no-deprecated",
	"typescript/no-duplicate-type-constituents",
	"typescript/no-floating-promises",
	"typescript/no-for-in-array",
	"typescript/no-generated-empty-object-type",
	"typescript/no-implied-eval",
	"typescript/no-meaningless-void-operator",
	"typescript/no-misused-promises",
	"typescript/no-misused-spread",
	"typescript/no-mixed-enums",
	"typescript/no-redundant-type-constituents",
	"typescript/no-unnecessary-boolean-literal-compare",
	"typescript/no-unnecessary-condition",
	"typescript/no-unnecessary-template-expression",
	"typescript/no-unnecessary-type-arguments",
	"typescript/no-unnecessary-type-assertion",
	"typescript/no-unnecessary-type-conversion",
	"typescript/no-unnecessary-type-parameters",
	"typescript/no-unsafe-argument",
	"typescript/no-unsafe-assignment",
	"typescript/no-unsafe-call",
	"typescript/no-unsafe-class-instance-assignment",
	"typescript/no-unsafe-enum-assignment",
	"typescript/no-unsafe-enum-comparison",
	"typescript/no-unsafe-member-access",
	"typescript/no-unsafe-return",
	"typescript/no-unsafe-unary-minus",
	"typescript/no-useless-default-assignment",
	"typescript/only-throw-error",
	"typescript/prefer-find",
	"typescript/prefer-includes",
	"typescript/prefer-optional-chain",
	"typescript/prefer-promise-reject-errors",
	"typescript/prefer-readonly",
	"typescript/prefer-reduce-type-parameter",
	"typescript/prefer-regexp-exec",
	"typescript/prefer-return-this-type",
	"typescript/prefer-string-starts-ends-with",
	"typescript/related-getter-setter-pairs",
	"typescript/require-await",
	"typescript/unbound-method",
	"typescript/use-unknown-in-catch-callback-variable",
];

function listAsErrors(rules: readonly string[]): Record<string, "error"> {
	return Object.fromEntries(rules.map((rule) => [rule, "error"]));
}

export default defineConfig({
	plugins: ["typescript", "unicorn", "import", "promise"],
	jsPlugins: ["eslint-plugin-sonarjs", { name: "repo", specifier: "./lint/repo-plugin.mjs" }],
	// Each rule is named, so an update of Oxlint does not turn one on by itself.
	categories: { correctness: "off" },
	options: {
		typeAware: true,
		denyWarnings: true,
		reportUnusedDisableDirectives: "error",
		// One way to write an exception: `oxlint-disable-next-line <rule> -- <reason>`.
		respectEslintDisableDirectives: false,
	},
	ignorePatterns: [
		// The packages, also those installed in a subfolder.
		"**/node_modules/**",
	],
	rules: {
		...buildSonarWayRules(),
		...listAsErrors(FILE_RULES),

		"typescript/ban-ts-comment": ["error", { minimumDescriptionLength: 10 }],
		"typescript/consistent-type-imports": [
			"error",
			{ prefer: "type-imports", fixStyle: "inline-type-imports" },
		],
		"no-unused-vars": [
			"error",
			{ argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
		],

		"sonarjs/cognitive-complexity": ["error", 15],
		// The `_` of "unused on purpose" is honored by `no-unused-vars`; this duplicate does not.
		"sonarjs/no-unused-vars": "off",
		// Every file here is a tool or its test: they launch `git`, `gh` and `pnpm` from the PATH by
		// design (an absolute path would tie them to one machine), and their regular expressions read
		// the brain's own files, not a stranger's input, so a slow backtracking case is no attack.
		"sonarjs/no-os-command-from-path": "off",
		"sonarjs/super-linear-regex": "off",

		"repo/name-shape": "error",
		"repo/no-ignored-result": "error",
		"repo/no-known-mistake": ["error", ...KNOWN_MISTAKES],
		"repo/no-misleading-sort": "error",
		"repo/no-missing-group": "error",
		"repo/no-selector-parameter": "error",
		"repo/require-exception-reason": "error",
	},
	overrides: [
		{
			files: ["**/*.ts"],
			rules: {
				...listAsErrors(TYPE_AWARE_RULES),
				// Interpolating a number or a boolean is safe; objects, nullish and `any` are still caught.
				"typescript/restrict-template-expressions": [
					"error",
					{ allowNumber: true, allowBoolean: true },
				],
				"typescript/restrict-plus-operands": [
					"error",
					{
						allowAny: false,
						allowBoolean: false,
						allowNullish: false,
						allowNumberAndString: false,
						allowRegExp: false,
					},
				],
				"typescript/return-await": ["error", "error-handling-correctness-only"],
				// `.sort()` without a comparator sorts numbers as strings; string arrays are fine.
				"typescript/require-array-sort-compare": ["error", { ignoreStringArrays: true }],
				// An empty string or `false` falling back is what `x || fallback` means here; numbers and
				// objects are still checked, where `||` and `??` differ only by mistake.
				"typescript/prefer-nullish-coalescing": [
					"error",
					{ ignorePrimitives: { string: true, boolean: true }, ignoreBooleanCoercion: true },
				],
			},
		},
	],
});
