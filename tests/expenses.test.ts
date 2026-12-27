import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runChecks } from "../template/scripts/lib/checks.ts";
import { EXPENSES_FILE, listExpensesErrors } from "../template/scripts/lib/expenses.ts";
import { buildDoc, createBrain, removeBrain, writeFile, writeGenerated } from "./fixtures.ts";

const roots: string[] = [];

afterEach(() => {
	for (const root of roots.splice(0)) removeBrain(root);
});

const PAGE = "50-operations/costs.md";
const BLOCKS = [
	"<!-- generated:expenses:start -->",
	"<!-- generated:expenses:end -->",
	"",
	"<!-- generated:expense-limits:start -->",
	"<!-- generated:expense-limits:end -->",
	"",
].join("\n");

const AGENTS = {
	id: "agents",
	name: "Agents",
	kind: "agents",
	billing: "flat",
	charge_day: 30,
	price: { amount: 100, noted_on: "2026-01-02" },
	// What it cost before its price changed: the table says the price of today.
	months: [{ month: "2025-12", amount: 20, noted_on: "2026-01-02" }],
	before_taxes: true,
	note: "one seat",
};
const CHECKS = {
	id: "checks",
	name: "Checks",
	kind: "checks",
	billing: "use",
	charge_day: 1,
	limit: { amount: 40, stops: true, noted_on: "2026-01-03" },
	months: [
		{ month: "2026-02", amount: 12.5, noted_on: "2026-02-20", projected: true },
		{ month: "2026-01", amount: 30, noted_on: "2026-02-01" },
	],
};
const HOSTING = {
	id: "hosting",
	name: "Hosting",
	kind: "hosting",
	billing: "use",
	charge_day: "last",
	limit: { amount: 60, stops: false, noted_on: "2026-01-04" },
	months: [],
};
const DOMAINS = {
	id: "domains",
	name: "Domains",
	kind: "domains",
	billing: "yearly",
	next_charge: "2026-07-31",
};
const EMAIL = { id: "email", name: "Email", kind: "email", billing: "free" };

function build(services: unknown[], page = BLOCKS): string {
	const root = createBrain();
	roots.push(root);
	writeFile(root, EXPENSES_FILE, JSON.stringify({ currency: "USD", services }));
	writeFile(root, PAGE, buildDoc({ id: "costs", title: "Costs", type: "process" }, page));
	return root;
}

function listFailed(root: string): string[] {
	return runChecks(root).flatMap(({ errors }) => errors);
}

describe("the tables of the expenses", () => {
	it("say what each service costs, when it is charged and the day it was read", () => {
		const root = build([AGENTS, CHECKS, HOSTING, DOMAINS, EMAIL]);
		writeGenerated(root);
		const page = readFileSync(join(root, PAGE), "utf8");
		expect(page).toContain("| Service | USD | Charged | Read on | Note |");
		expect(page).toContain(
			"| Agents | 100, plus taxes | day 30 of the month | 2026-01-02 | one seat |",
		);
		// The latest month, whatever the order they are written in.
		expect(page).toContain(
			"| Checks | 12.5 in 2026-02, projected | day 1 of the month | 2026-02-20 | - |",
		);
		// What nobody read is never a zero.
		expect(page).toContain("| Hosting | not noted | the last day of the month | - | - |");
		expect(page).toContain("| Domains | not noted | once a year, next on 2026-07-31 | - | - |");
		expect(page).toContain("| Email | 0 | nothing fixed | - | - |");
	});

	it("say each limit and what happens when it is reached", () => {
		const root = build([AGENTS, CHECKS, HOSTING]);
		writeGenerated(root);
		const page = readFileSync(join(root, PAGE), "utf8");
		expect(page).toContain("| Checks | 40 | it stops | 2026-01-03 |");
		expect(page).toContain("| Hosting | 60 | it only warns | 2026-01-04 |");
		expect(page).not.toContain("| Agents | 40");
	});

	it("pass the check once generated, and fail when the file changes and they do not", () => {
		const root = build([CHECKS]);
		writeGenerated(root);
		expect(listFailed(root)).toEqual([]);
		const changed = { ...CHECKS, limit: { ...CHECKS.limit, amount: 50 } };
		writeFile(root, EXPENSES_FILE, JSON.stringify({ currency: "USD", services: [changed] }));
		expect(listFailed(root)).toEqual([`${PAGE}: out of date, run pnpm generate`]);
	});

	it("fail when a page asks for one and the file is missing, or the block has no end", () => {
		const root = createBrain();
		roots.push(root);
		writeFile(root, PAGE, buildDoc({ id: "costs", type: "process" }, BLOCKS));
		expect(listFailed(root)).toContain(
			`${PAGE}: its generated:expenses table needs a valid ${EXPENSES_FILE}`,
		);
		const open = build([CHECKS], "<!-- generated:expenses:start -->\n");
		expect(listFailed(open)).toContain(`${PAGE}: the end of generated:expenses is missing`);
	});

	it("leave alone a page that only names a block in a sentence", () => {
		const root = build([CHECKS], "It goes in `<!-- generated:expenses:start -->`.\n");
		writeGenerated(root);
		expect(listFailed(root)).toEqual([]);
	});
});

describe("listExpensesErrors", () => {
	const list = (...services: unknown[]): string[] => listExpensesErrors(build(services));

	it("accepts a brain without the file, and every kind of charge", () => {
		const root = createBrain();
		roots.push(root);
		expect(listExpensesErrors(root)).toEqual([]);
		expect(list(AGENTS, CHECKS, HOSTING, DOMAINS, EMAIL)).toEqual([]);
	});

	it("names a service or a month that is there twice", () => {
		const [month] = CHECKS.months;
		expect(list(EMAIL, EMAIL)).toEqual([`${EXPENSES_FILE}: the service email is there twice`]);
		expect(list({ ...CHECKS, months: [month, month] })).toEqual([
			`${EXPENSES_FILE}: checks has 2026-02 twice`,
		]);
	});

	it.each([
		["a flat service without its price", { ...AGENTS, price: undefined }],
		["a figure without the day it was read", { ...AGENTS, price: { amount: 1 } }],
		["one billed by use without its months", { ...CHECKS, months: undefined }],
		["a free one with a price", { ...EMAIL, price: AGENTS.price }],
		["a negative amount", { ...AGENTS, price: { amount: -1, noted_on: "2026-01-01" } }],
		["an organization that is a path", { ...CHECKS, github_organization: "acme/../other" }],
		["a key nobody knows", { ...EMAIL, password: "x" }],
	])("refuses %s", (_, service) => {
		expect(list(service)).not.toEqual([]);
	});

	it("says so when the file is not JSON", () => {
		const root = build([]);
		writeFile(root, EXPENSES_FILE, "currency: USD");
		expect(listExpensesErrors(root)).toEqual([`${EXPENSES_FILE}: it is not valid JSON`]);
	});
});
