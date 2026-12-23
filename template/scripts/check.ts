// Checks the whole brain: configuration, frontmatter, languages, links, catalog, that what is
// generated is up to date, the contracts with other repositories, and that the template's files
// are the ones its version delivered; then what each extension generates (`lib/extensions.ts`). It
// exits with 1 if something fails, so CI stops.
import { runChecks } from "./lib/checks.ts";
import { listExtensionChecks } from "./lib/extensions.ts";

const root = process.cwd();
const results = [...runChecks(root), ...(await listExtensionChecks(root))];
for (const { name, errors } of results) {
	if (errors.length === 0) {
		console.log(`  ok    ${name}`);
		continue;
	}
	console.log(`  fail  ${name}`);
	for (const error of errors) console.log(`        ${error}`);
}
const failed = results.filter((result) => result.errors.length > 0).length;
console.log(failed === 0 ? "\nThe brain is consistent." : `\n${String(failed)} check(s) failed.`);
process.exitCode = failed === 0 ? 0 : 1;
