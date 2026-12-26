// @ts-check
import exceptionReasonRule from "./exception-reason-rule.mjs";
import ignoredResultRule from "./ignored-result-rule.mjs";
import misleadingSortRule from "./misleading-sort-rule.mjs";
import missingGroupRule from "./missing-group-rule.mjs";
import nameShapeRule from "./name-shape-rule.mjs";
import selectorParameterRule from "./selector-parameter-rule.mjs";
import syntaxRule from "./syntax-rule.mjs";

/** The rules Oxlint does not bring, which `oxlint.config.ts` turns on as `repo/<name>`. */
const repoPlugin = {
	meta: { name: "repo" },
	rules: {
		"name-shape": nameShapeRule,
		"no-ignored-result": ignoredResultRule,
		"no-known-mistake": syntaxRule,
		"no-misleading-sort": misleadingSortRule,
		"no-missing-group": missingGroupRule,
		"no-selector-parameter": selectorParameterRule,
		"require-exception-reason": exceptionReasonRule,
	},
};

export default repoPlugin;
