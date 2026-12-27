// Writes what comes from the brain data: `llms.txt` from the frontmatter, the product table and
// diagram from `catalog.yaml`, the tables of `expenses.json` in the pages that ask for them, and what
// each extension generates (`lib/extensions.ts`). What it writes is never edited by hand.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { readBrainConfig } from "./lib/config.ts";
import { readCatalog } from "./lib/catalog.ts";
import { readBrainDocs } from "./lib/docs.ts";
import { buildExtensionFiles } from "./lib/extensions.ts";
import { listGeneratedFiles } from "./lib/generated.ts";

const root = process.cwd();
const config = readBrainConfig(root);
const own = listGeneratedFiles(root, config, readBrainDocs(root, config), readCatalog(root));
const extensions = await buildExtensionFiles(
	root,
	own.files.map((file) => file.rel),
);
for (const file of [...own.files, ...extensions.files]) {
	const path = join(root, file.rel);
	let current = "";
	try {
		current = readFileSync(path, "utf8").replaceAll("\r\n", "\n");
	} catch {
		// Does not exist yet: it is written.
	}
	if (current === file.content) continue;
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, file.content);
	console.log(`  wrote ${file.rel}`);
}
const errors = [...own.errors, ...extensions.errors];
for (const error of errors) console.error(`  fail  ${error}`);
process.exitCode = errors.length === 0 ? 0 : 1;
