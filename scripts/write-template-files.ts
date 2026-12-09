// Writes `template/.template-files.json`, the hash of each file a brain receives as is, so a brain's
// `pnpm check` can tell an edit or a copy from another version. Run it after changing one of them:
// `tests/template-files.test.ts` fails while the record is out of date.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildTemplateFiles, TEMPLATE_FILES } from "../template/scripts/lib/template-files.ts";

const template = join(import.meta.dirname, "..", "template");
writeFileSync(join(template, TEMPLATE_FILES), buildTemplateFiles(template));
console.log(`  wrote template/${TEMPLATE_FILES}`);
