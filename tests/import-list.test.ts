import { describe, expect, it } from "vitest";
import { stringify } from "yaml";
import { isPage, parseImportList } from "../template/scripts/lib/import-list.ts";
import {
	describePath,
	includesText,
	normalizeText,
	statesFact,
} from "../template/scripts/lib/import-text.ts";
import { buildImportItems, IMPORT_PAGE, IMPORT_SECRET } from "./fixtures.ts";

type Fields = Record<string, unknown>;

function listErrors(list: Fields = {}, items: unknown = buildImportItems()): string {
	const fields = { base: "0a1b2c3", owner_approved_by: "director", approved_by: "owner", items };
	const parsed = parseImportList(stringify({ ...fields, ...list }));
	// A list with an error is never compared.
	expect(parsed.list === null).toBe(parsed.errors.length > 0);
	return parsed.errors.join("\n");
}

describe("the list of an import", () => {
	it("is read whole", () => {
		expect(listErrors()).toBe("");
	});

	it.each<[string, Fields, string]>([
		["this company has not approved it", { approved_by: " " }, "`approved_by` is empty"],
		["the other owner has not", { owner_approved_by: "" }, "`owner_approved_by` is empty"],
		["it has no items", { items: [] }, "it has no items"],
		["its items are not a list", { items: "all" }, "it has no items"],
		["an item is a text", { items: ["one"] }, "item in place 1: is not an item"],
		["it has an unknown key", { aproved_by: "owner" }, "it has a key that is none of"],
		["`base` is a number", { base: 1_234_567 }, "`base` has to be the id of a commit"],
		["`base` is a name that moves", { base: "HEAD" }, "`base` has to be the id of a commit"],
	])("fails if %s", (_, fields, message) => {
		expect(listErrors(fields)).toContain(message);
	});

	it.each<[string, 0 | 1 | 2, Fields, string]>([
		["has no `find`", 0, { find: [] }, "item 1: needs `find`"],
		["has a figure without quotes", 0, { find: [20] }, "item 1: `find` has to be a list of texts"],
		["has no `find` for its question", 1, { find: undefined }, "item 2: needs `find`"],
		["has no `never`", 2, { never: undefined }, "item 3: needs `never`"],
		["has a blank `never`", 2, { never: [" "] }, "item 3: `never` has to be a list of texts"],
		["has a number to leave out", 2, { never: [5_550_100] }, "item 3: `never` has to be"],
		["has no page", 0, { to: undefined }, "item 1: needs a `to` that is a page"],
		["writes out of the folders", 0, { to: "scripts/x.md" }, "item 1: needs a `to`"],
		["has no decision", 0, { decision: "maybe" }, "item 1: `decision` has to be"],
		["does not say where it comes from", 0, { from: [] }, "item 1: needs `from`"],
		["joins two files in one", 0, { from: "inbox/a.md, inbox/b.md" }, "item 1: needs `from`"],
		["has an unknown key", 2, { "owner-only": true }, "item 3: has a key that is none of"],
		["is the owner's and goes in", 0, { owner_only: true }, "item 1: is `owner_only`"],
		["does not say whose it is", 2, { owner_only: "yes" }, "item 3: `owner_only` has to be"],
		["repeats a number", 1, { id: 1 }, "item 1: another item has the same `id`"],
		["has no number", 1, { id: "two" }, "item in place 2: needs an `id`"],
	])("fails if an item %s", (_, index, fields, message) => {
		const items = buildImportItems();
		items[index] = { ...items[index], ...fields };
		expect(listErrors({}, items)).toContain(message);
	});

	it("asks for the yes of the other owner also when a path goes out of the inbox", () => {
		const [item] = buildImportItems();
		const items = [{ ...item, from: ["inbox/../../agency/page.md"] }];
		expect(listErrors({ owner_approved_by: undefined }, items)).toContain("`owner_approved_by`");
		expect(listErrors({ owner_approved_by: undefined }, [item])).toBe("");
	});

	it("says where it cannot be read, without quoting it", () => {
		const { errors } = parseImportList(`items:\n  - never: ["${IMPORT_SECRET}"\n  x: [`);
		expect(errors.join("\n")).toMatch(/^is not valid YAML, at line \d+$/);
		expect(parseImportList("").errors).toEqual(["is empty"]);
		expect(parseImportList("items: [*Boreal]").errors).toEqual([
			"is not valid YAML: every text goes in quotes",
		]);
	});

	it("takes a path as Windows writes it", () => {
		const [item] = buildImportItems();
		const { list } = parseImportList(
			stringify({
				base: "0a1b2c3",
				approved_by: "owner",
				items: [{ ...item, from: [String.raw`inbox\notes\a.md`] }],
			}),
		);
		expect(list?.items[0]?.from).toEqual(["inbox/notes/a.md"]);
	});
});

describe("where an import writes", () => {
	it.each([IMPORT_PAGE, "10-brand/tokens/colors.json", "20-product/catalog.yaml"])(
		"can be %s",
		(path) => {
			expect(isPage(path)).toBe(true);
		},
	);

	it.each([
		".github/workflows/extra.yml",
		".claude/commands/x.md",
		"brain.config.yaml",
		"README.md",
		"50-operations/../scripts/x.md",
		"50-operations/.claude/x.md",
		"50-operations/run.ts",
		"50-operations/CLAUDE.md",
		"50-operations/a/agents.md",
		"00-company/access.yaml",
		"/50-operations/x.md",
		String.raw`50-operations\x.md`,
	])("is never %s", (path) => {
		expect(isPage(path)).toBe(false);
	});
});

describe("how a text is found", () => {
	it("takes a fact only whole", () => {
		const text = "In 2026, 1,020 loaves at 16:20 and 5.20 EUR; the bakery.";
		expect(statesFact(text, "20")).toBe(false);
		expect(statesFact(text, "bake")).toBe(false);
		expect(statesFact(text, "5.20 eur")).toBe(true);
		expect(statesFact("From (20) loaves.", "20")).toBe(true);
		expect(statesFact("Costs $5 [a+b].", "$5 [a+b]")).toBe(true);
	});

	it("takes a text left out also without its accents and with other signs", () => {
		expect(includesText("docs/cafe-boreal.md", "Café Boreal")).toBe(true);
		expect(includesText("docs/acme-s-a.md", "Acme S.A.")).toBe(true);
		expect(includesText("Call 555 **0100**.", "555-0100")).toBe(true);
		// Without its signs, a short one would be in too many places.
		expect(includesText("From 42 loaves.", "42%")).toBe(false);
		expect(includesText("Smart Boreal", "art boreal")).toBe(true);
		expect(includesText("Smart-Boreal", "art boreal")).toBe(false);
	});

	it.each([
		["42%", "42 %"],
		["42%", "42&nbsp;%"],
		["42%", "**42** %"],
		["42 %", "42&percnt;"],
		["$1,200", "$ 1,200"],
		["$1,200", "$1200"],
		["$1,200", "$1.200,00"],
		["$1200", "$1 200"],
		["1.200 €", "1200&#8364;"],
		["5,20 €", "5.20 €"],
		["90 EUR an hour", "90EUR an hour"],
		["42 percent", "42&nbsp;percent"],
		["42 percent", "42 **percent**"],
		["42 percent", "42&shy; per&#xAD;cent"],
		["$1,200", "1,200 $"],
		["1.200 €", "€1,200"],
		["$1,200 a month", "1200$ a month"],
		["EUR 1,200", "1.200 EUR"],
		["555 0100", "(555)-01-00"],
		["555 0100", "212.555.0100"],
		["555 0100", "212-555-0100"],
		["555 0100", "+12125550100"],
		["1234 5678", "+52.55.1234.5678"],
		["0100", "555.0100"],
		["555 0100", "555–0100"],
		["555 0100", "555 | 0100"],
		["555 0100", "555 = 0100"],
		["555.01.00", "555-01-00"],
		["Café Boreal", "Caf&eacute; Boreal"],
		["90 EUR", "EUR 90"],
		["90 EUR", "90,00 EUR"],
		["Rye 700", "rye-700"],
		["Rye 700", "Rye 700.50"],
		["server 10.0.0", "server 10.0.0.5"],
		["0100 199 mobile", "555.0100.199 mobile"],
		["R&D 2026", "r-d-2026"],
		["42% margin", "42-margin"],
		["01.23.45.67.89", "0123456789"],
		["5550100", "555.0100"],
		["555 0100", "555.01.00"],
		["$1,200.00", "$1,200"],
		["90,00 EUR", "90 EUR"],
		["5.20 EUR", "5-20-eur"],
		["server 10.0.0", "server-10-0-0"],
		["margin $1,200", "margin = $1200"],
		["42%", "<b>42</b>%"],
		["42%", "42\u{200E}%"],
		["Café Boreal", "Café <b>Boreal</b>"],
		["Café Boreal", "caf%C3%A9-boreal.md"],
		["42 percent", "42%20percent"],
		["Café Boreal", String.raw`Caf\u00e9 Boreal`],
		["Ångström", "&Aring;ngstr&ouml;m"],
		["9pass1234", "x-79pass12347"],
	])("takes %s for left out if a page says %s", (part, text) => {
		expect(includesText(`It says ${text}, since 2026.`, part)).toBe(true);
	});

	it.each([
		["42%", "142 %"],
		["42%", "142%"],
		["42%", "3.42 %"],
		["42%", "4.2 %"],
		["42%", "4 2%"],
		["42%", "42 loaves"],
		["4.2%", "42%"],
		["$1,200", "$1,200,500"],
		["$1,200", "$1,200.50"],
		["$1,200", "$11,200"],
		["$1,200", "1200 loaves"],
		["$1,200", "11,200 $"],
		["$1,200", "3.1,200 $"],
		["1200", "11200"],
		["42", "3.42"],
		["555 0100", "555 01001"],
		["90 EUR", "2.90 EUR"],
		["90 EUR", "2,90 EUR"],
		["90 EUR", "190 EUR"],
		["90 EUR", "EUR 2.90"],
		["90 EUR", "EUR 90.50"],
		["42 percent", "142 percent"],
		["42 percent", "1.42 percent"],
		["42% margin", "1.42% margin"],
		["Rye 700", "Rye 7000"],
		["5.20 EUR", "5.25 EUR"],
		["art boreal", "artboreal"],
		["7 smart boreal", "7 smartboreal"],
	])("does not take %s for left out if a page says %s", (part, text) => {
		expect(includesText(`It says ${text}, since 2026.`, part)).toBe(false);
	});

	it("leaves an entity that it does not know, or that is no character", () => {
		const text = "&unknown; &constructor; &#9999999;";
		expect(normalizeText(text)).toBe(text);
	});

	it("names a path by the folder that does not hold what was left out", () => {
		expect(describePath("a/b/page.md", ["secret"])).toBe("a/b/page.md");
		expect(describePath("a/the_secret/page.md", ["the secret"])).toBe("a file in a/");
		expect(describePath("secret/page.md", ["secret"])).toBe("a file");
	});
});
