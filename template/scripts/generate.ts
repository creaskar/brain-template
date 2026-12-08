// Writes what comes from the brain data: `llms.txt` from the frontmatter, and the product table and
// diagram from `catalog.yaml`. What it writes is never edited by hand.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readBrainConfig } from "./lib/config.ts";
import { readCatalog } from "./lib/catalog.ts";
import { readBrainDocs } from "./lib/docs.ts";
import { listGeneratedFiles } from "./lib/generated.ts";

const root = process.cwd();
const config = readBrainConfig(root);
const { files, errors } = listGeneratedFiles(
	root,
	config,
	readBrainDocs(root, config),
	readCatalog(root),
);
for (const file of files) {
	const path = join(root, file.rel);
	let current = "";
	try {
		current = readFileSync(path, "utf8").replaceAll("\r\n", "\n");
	} catch {
		// Does not exist yet: it is written.
	}
	if (current === file.content) continue;
	writeFileSync(path, file.content);
	console.log(`  wrote ${file.rel}`);
}
for (const error of errors) console.error(`  fail  ${error}`);
process.exitCode = errors.length === 0 ? 0 : 1;
