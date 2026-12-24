// @ts-check
/**
 * The code lint of brain-template and of every brain it renders: the same file in both places
 * of brain-template (`eslint.config.mjs` and `template/eslint.config.mjs`, which its
 * `tests/lint-config.test.ts` keeps equal), so a change to it reaches every brain with a version.
 *
 * It holds the strict-type-checked and stylistic-type-checked presets of typescript-eslint, SonarJS
 * with its whole recommended profile, the rules SonarLint's "Sonar way" profile borrows from ESLint
 * core, typescript-eslint, unicorn and promise, and the shape of the names, so the editor and the
 * lint say the same. Formatting is Prettier's: `eslint-config-prettier` goes last and turns off every
 * rule that would fight it.
 */

import { defineConfig } from "eslint/config";
import prettier from "eslint-config-prettier";
import promise from "eslint-plugin-promise";
import sonarjs from "eslint-plugin-sonarjs";
import unicorn from "eslint-plugin-unicorn";
import tseslint from "typescript-eslint";

/**
 * The rules of SonarLint's "Sonar way" profile that come from other plugins, keyed by the Sonar
 * key the editor shows. The React, JSX accessibility and import ones are left out: there is no
 * JSX here, and the scripts import by relative path.
 */
const SONAR_WAY_RULES = [
	["S107", "max-params"],
	["S108", "no-empty"],
	["S878", "no-sequences"],
	["S1068", "no-unused-private-class-members"],
	["S1143", "no-unsafe-finally"],
	["S1199", "no-lone-blocks"],
	["S1314", "no-octal"],
	["S1516", "no-multi-str"],
	["S1534", "@typescript-eslint/no-dupe-class-members"],
	["S1656", "no-self-assign"],
	["S1751", "no-unreachable-loop"],
	["S1788", "@typescript-eslint/default-param-last"],
	["S2189", "no-unmodified-loop-condition"],
	["S2430", "new-cap"],
	["S2685", "no-caller"],
	["S2688", "use-isnan"],
	["S2814", "@typescript-eslint/no-redeclare"],
	["S2933", "@typescript-eslint/prefer-readonly"],
	["S3799", "no-empty-pattern"],
	["S6325", "prefer-regex-literals"],
	["S6509", "no-extra-boolean-cast"],
	["S6523", "no-unsafe-optional-chaining"],
	["S6534", "no-loss-of-precision"],
	["S6535", "no-nonoctal-decimal-escape"],
	["S6535", "no-useless-escape"],
	["S6572", "@typescript-eslint/prefer-enum-initializers"],
	["S6635", "no-constructor-return"],
	["S6637", "no-extra-bind"],
	["S6638", "no-constant-binary-expression"],
	["S6643", "no-extend-native"],
	["S6644", "no-unneeded-ternary"],
	["S6645", "no-undef-init"],
	["S6650", "no-useless-rename"],
	["S6653", "prefer-object-has-own"],
	["S6654", "no-proto"],
	["S6657", "no-octal-escape"],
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
	["S7734", "unicorn/no-named-default"],
	["S7736", "unicorn/no-negation-in-equality-check"],
	["S7737", "unicorn/no-object-as-default-parameter"],
	["S7738", "unicorn/no-single-promise-in-promise-methods"],
	["S7739", "unicorn/no-thenable"],
	["S7740", "unicorn/no-this-assignment"],
	["S7741", "unicorn/no-typeof-undefined"],
	["S7742", "unicorn/no-unnecessary-polyfills"],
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
];

/**
 * The options SonarLint runs each rule with, where they differ from the rule's own: the same rule
 * with other options flags other lines, and the editor and the lint would disagree.
 * @type {Record<string, unknown>}
 */
const SONAR_OPTIONS = {
	"max-params": { max: 7 },
	"no-empty": { allowEmptyCatch: true },
	"new-cap": { newIsCap: true, capIsNew: false, properties: false },
	"@typescript-eslint/no-redeclare": { builtinGlobals: false, ignoreDeclarationMerge: true },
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

const sonarWayRules = Object.fromEntries(
	SONAR_WAY_RULES.map(([, rule]) => {
		const options = SONAR_OPTIONS[rule];
		return [rule, options ? ["error", options] : "error"];
	}),
);

export default defineConfig(
	{ ignores: ["**/node_modules/**"] },

	// The typescript-eslint parser and plugin for every file: the Sonar way rules below name some of
	// its rules, and they apply to the plain JavaScript too.
	tseslint.configs.base,

	// The root of each file's tsconfig is this config's own folder. Without it typescript-eslint infers
	// one from the configs loaded, and fails in a repository with a second one in a subfolder: ESLint
	// loads the config nearest to each file.
	{ languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } } },

	// SonarJS, its whole recommended profile: the same one SonarLint runs in the editor.
	sonarjs.configs.recommended,

	// The rest of the Sonar way profile, and the scripts as the ES modules they are.
	{
		plugins: { unicorn, promise },
		rules: {
			...sonarWayRules,
			// The scripts run on Node 24 as ES modules: `import.meta.dirname` is the file's folder, and
			// rebuilding it with `fileURLToPath` says the same thing a second way.
			"unicorn/prefer-import-meta-properties": "error",
		},
	},

	// Typed linting, with each file's nearest tsconfig.
	{
		files: ["**/*.ts"],
		extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
		languageOptions: { parserOptions: { projectService: true } },
		rules: {
			// Interpolating a number or a boolean is safe; objects, nullish and `any` are still caught.
			"@typescript-eslint/restrict-template-expressions": [
				"error",
				{ allowNumber: true, allowBoolean: true },
			],
			"@typescript-eslint/no-confusing-void-expression": "off",
			// `.sort()` without a comparator sorts numbers as strings; string arrays are fine.
			"@typescript-eslint/require-array-sort-compare": ["error", { ignoreStringArrays: true }],
			"@typescript-eslint/consistent-type-imports": [
				"error",
				{ prefer: "type-imports", fixStyle: "inline-type-imports" },
			],
			"@typescript-eslint/no-unused-vars": [
				"error",
				{ argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
			],
			// An empty string or `false` falling back is what `x || fallback` means here; numbers and
			// objects are still checked, where `||` and `??` differ only by mistake.
			"@typescript-eslint/prefer-nullish-coalescing": [
				"error",
				{ ignorePrimitives: { string: true, boolean: true }, ignoreBooleanCoercion: true },
			],
			// It asks for `x!`, which `no-non-null-assertion` forbids; typescript-eslint documents the clash.
			"@typescript-eslint/non-nullable-type-assertion-style": "off",

			// The shape of a name. What a function's verb promises no linter sees.
			"@typescript-eslint/naming-convention": [
				"error",
				{ selector: "default", format: ["camelCase"], leadingUnderscore: "allow" },
				{ selector: "import", format: ["camelCase", "PascalCase"] },
				{ selector: "variable", format: ["camelCase", "UPPER_CASE"], leadingUnderscore: "allow" },
				{ selector: "parameter", format: ["camelCase"], leadingUnderscore: "allow" },
				{ selector: "typeLike", format: ["PascalCase"] },
				{ selector: "enumMember", format: ["UPPER_CASE", "PascalCase"] },
				// A property mirrors someone else's contract (a YAML key, a JSON field, a CLI flag): its
				// shape is decided by whoever defines it.
				{ selector: ["property", "objectLiteralMethod", "typeProperty"], format: null },
			],

			"sonarjs/cognitive-complexity": ["error", 15],
			// An await in a loop is sequential on purpose in these scripts (one file, one command at a
			// time); the fix the rule suggests, `Promise.all`, would interleave their output.
			"no-await-in-loop": "off",
			// The `_` of "unused on purpose" is honored by `@typescript-eslint/no-unused-vars`; this
			// duplicate does not.
			"sonarjs/no-unused-vars": "off",
			// Strict TypeScript checks these with the real types; the Sonar versions misread unions.
			"sonarjs/function-return-type": "off",
			"sonarjs/different-types-comparison": "off",
			"sonarjs/argument-type": "off",
			// Internal keys (paths, rule ids) sorted by code unit are the order they need.
			"sonarjs/no-alphabetical-sort": "off",
			// Every file here is a tool or its test: they launch `git`, `gh` and `pnpm` from the PATH by
			// design (an absolute path would tie them to one machine), and their regular expressions read
			// the brain's own files, not a stranger's input, so a slow backtracking case is no attack.
			"sonarjs/no-os-command-from-path": "off",
			"sonarjs/super-linear-regex": "off",
		},
	},

	// This config and any other plain JavaScript: no types to check them with.
	{ files: ["**/*.{js,mjs,cjs}"], extends: [tseslint.configs.disableTypeChecked] },

	prettier,
);
