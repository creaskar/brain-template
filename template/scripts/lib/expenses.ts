// What the company pays lives in one file, `50-operations/expenses.json`. The pages that show it
// take their tables from here, so a figure is written once and no page is left behind. It is JSON,
// so that an application reads it with nothing else. The file is optional.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { escapeCell } from "./markdown.ts";
import { listSchemaErrors } from "./schemas.ts";

export const EXPENSES_FILE = "50-operations/expenses.json";

interface Month {
	/** `2026-01`. */
	month: string;
	amount: number;
	noted_on: string;
	projected?: boolean;
}

export interface Service {
	id: string;
	name: string;
	kind: string;
	billing: "flat" | "use" | "yearly" | "free";
	charge_day?: number | "last";
	next_charge?: string;
	price?: { amount: number; noted_on: string };
	before_taxes?: boolean;
	note?: string;
	limit?: { amount: number; stops: boolean; noted_on: string };
	months?: Month[];
	github_organization?: string;
}

export interface Expenses {
	currency: string;
	services: Service[];
}

function parseFile(root: string): unknown {
	return JSON.parse(readFileSync(join(root, EXPENSES_FILE), "utf8"));
}

function findRepeated(values: readonly string[]): string[] {
	return [...new Set(values.filter((value, index) => values.indexOf(value) !== index))];
}

/** The errors of the file; empty when it is right or the brain has none. */
export function listExpensesErrors(root: string): string[] {
	if (!existsSync(join(root, EXPENSES_FILE))) return [];
	let data: unknown;
	try {
		data = parseFile(root);
	} catch {
		return [`${EXPENSES_FILE}: it is not valid JSON`];
	}
	const errors = listSchemaErrors(root, "expenses", data);
	if (errors.length > 0) return errors.map((error) => `${EXPENSES_FILE}: ${error}`);
	const { services } = data as Expenses;
	return [
		...findRepeated(services.map(({ id }) => id)).map((id) => `the service ${id} is there twice`),
		...services.flatMap(({ id, months = [] }) =>
			findRepeated(months.map(({ month }) => month)).map((month) => `${id} has ${month} twice`),
		),
	].map((error) => `${EXPENSES_FILE}: ${error}`);
}

/** What the file says, or null when the brain has none or it is wrong (`listExpensesErrors`). */
export function findExpenses(root: string): Expenses | null {
	if (!existsSync(join(root, EXPENSES_FILE)) || listExpensesErrors(root).length > 0) return null;
	return parseFile(root) as Expenses;
}

function findLastMonth(service: Service): Month | undefined {
	return service.months?.toSorted((one, other) => one.month.localeCompare(other.month)).at(-1);
}

/** What it costs, and the day somebody read it. */
function describeCost(service: Service): [string, string] {
	if (service.billing === "free") return ["0", "-"];
	const taxes = service.before_taxes ? ", plus taxes" : "";
	if (service.price) return [`${String(service.price.amount)}${taxes}`, service.price.noted_on];
	const last = findLastMonth(service);
	if (!last) return ["not noted", "-"];
	const projected = last.projected ? ", projected" : "";
	return [`${String(last.amount)} in ${last.month}${projected}${taxes}`, last.noted_on];
}

function describeCharge({ billing, charge_day: day, next_charge: next }: Service): string {
	if (billing === "free") return "nothing fixed";
	if (billing === "yearly") return `once a year, next on ${next ?? ""}`;
	return day === "last" ? "the last day of the month" : `day ${String(day)} of the month`;
}

function buildTable(header: readonly string[], rows: readonly string[][]): string {
	return [header, header.map(() => "---"), ...rows]
		.map((cells) => `| ${cells.map((cell) => escapeCell(cell)).join(" | ")} |`)
		.join("\n");
}

function buildServices({ currency, services }: Expenses): string {
	return buildTable(
		["Service", currency, "Charged", "Read on", "Note"],
		services.map((service) => {
			const [cost, day] = describeCost(service);
			return [service.name, cost, describeCharge(service), day, service.note ?? "-"];
		}),
	);
}

function buildLimits({ currency, services }: Expenses): string {
	const rows = services.flatMap(({ limit, name }) =>
		limit
			? [[name, String(limit.amount), limit.stops ? "it stops" : "it only warns", limit.noted_on]]
			: [],
	);
	if (rows.length === 0) return "No service has a limit.";
	return buildTable(["Service", `${currency} a month`, "When it is reached", "Read on"], rows);
}

/** The tables a page can ask for, by the name of their block. */
export const EXPENSES_BLOCKS: Readonly<Record<string, (expenses: Expenses) => string>> = {
	expenses: buildServices,
	"expense-limits": buildLimits,
};
