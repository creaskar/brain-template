// Writes `template/.template-files.json`, the hash of each file a brain receives as is, so a brain's
// `pnpm check` can tell an edit or a copy from another version. Run it after changing one of them:
// `tests/template-files.test.ts` fails while the record is out of date.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildTemplateFiles, TEMPLATE_FILES } from "../template/scripts/lib/template-files.ts";

const template = join(dirname(fileURLToPath(import.meta.url)), "..", "template");
writeFileSync(join(template, TEMPLATE_FILES), buildTemplateFiles(template));
console.log(`  wrote template/${TEMPLATE_FILES}`);
