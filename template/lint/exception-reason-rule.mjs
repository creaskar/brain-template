// @ts-check

/**
 * An exception to a rule says why on its own line: `oxlint-disable-next-line <rule> -- <reason>`.
 * Oxlint finds the ones nobody needs any more, but takes one without a reason, and whoever reads it
 * later cannot tell whether it still holds.
 */

const EXCEPTION = /^\s*oxlint-disable(?:-next-line|-line)?(?:\s|$)/;
const REASON = /\s--\s+\S/;

/** @type {import("@oxlint/plugins").Rule} */
const rule = {
	meta: {
		type: "problem",
		docs: { description: "Requires the reason of each exception to a rule, on its line." },
		schema: [],
		messages: { unexplained: "This exception does not say why: end it with ` -- <reason>`." },
	},
	create(context) {
		return {
			Program() {
				for (const comment of context.sourceCode.getAllComments()) {
					if (!EXCEPTION.test(comment.value) || REASON.test(comment.value)) continue;
					context.report({ loc: comment.loc, messageId: "unexplained" });
				}
			},
		};
	},
};

export default rule;
