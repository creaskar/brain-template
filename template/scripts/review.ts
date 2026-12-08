// What needs a review, without failing: drafts, overdue reviews, links to retired documents and
// products whose status contradicts what is known about them. /brain-review uses it.
import { readBrainConfig } from "./lib/config.ts";
import { readCatalog } from "./lib/catalog.ts";
import { readBrainDocs } from "./lib/docs.ts";
import { listReviewItems } from "./lib/review.ts";

const root = process.cwd();
const config = readBrainConfig(root);
const today = new Date().toISOString().slice(0, 10);
const items = listReviewItems(readBrainDocs(root, config), readCatalog(root), today);
if (items.length === 0) console.log("Nothing to review.");
for (const item of items) console.log(`  ${item.kind.padEnd(10)} ${item.message}`);
