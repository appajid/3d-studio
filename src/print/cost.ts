/** What a person pays for things. Kept on this computer and used for every project. */
export type CostRates = {
  currency: string; spoolPrice: number; spoolGrams: number; resinPrice: number; powerWatts: number; electricityPrice: number;
  wearPerHour: number; workPerHour: number; designPerHour: number; failurePercent: number; profitPercent: number; taxPercent: number;
};
/** What this one job needs. */
export type CostJob = { copies: number; handsOnMinutes: number; designMinutes: number; otherCost: number };
export type CostUsage = { grams?: number; resinMl?: number; seconds?: number };
export type CostLine = { key: "material" | "electricity" | "wear" | "work" | "design" | "other" | "failure"; amount: number };
export type CostEstimate = { lines: CostLine[]; each: number; all: number; price: number; priceWithTax: number; missing: string[] };

export const emptyRates: CostRates = { currency: "", spoolPrice: 0, spoolGrams: 1000, resinPrice: 0, powerWatts: 0, electricityPrice: 0,
  wearPerHour: 0, workPerHour: 0, designPerHour: 0, failurePercent: 0, profitPercent: 0, taxPercent: 0 };
export const emptyJob: CostJob = { copies: 1, handsOnMinutes: 0, designMinutes: 0, otherCost: 0 };
export const costLabels: Record<CostLine["key"], string> = {
  material: "Material", electricity: "Electricity", wear: "Printer wear", work: "Your hands-on work", design: "Design, shared across copies",
  other: "Other costs, shared across copies", failure: "Allowance for failed prints",
};
const limits: Partial<Record<keyof CostRates | keyof CostJob, [number, number]>> = {
  spoolGrams: [1, 100_000], failurePercent: [0, 100], profitPercent: [0, 1000], taxPercent: [0, 100], copies: [1, 100_000],
};
export function costLimit(key: keyof CostRates | keyof CostJob): [number, number] { return limits[key] ?? [0, 10_000_000]; }

function clean<T extends object>(defaults: T, input: unknown): T {
  const source = input && typeof input === "object" ? input as Record<string, unknown> : {};
  return Object.fromEntries(Object.entries(defaults).map(([key, initial]) => {
    const value = source[key];
    if (key === "currency") return [key, typeof value === "string" && /^[A-Z]{3}$/.test(value) ? value : initial];
    const [min, max] = costLimit(key as keyof CostRates);
    return [key, typeof value === "number" && Number.isFinite(value) && value >= min && value <= max &&
      (key !== "copies" || Number.isInteger(value)) ? value : initial];
  })) as T;
}
export const readRates = (input: unknown) => clean(emptyRates, input);
export const readJob = (input: unknown) => clean(emptyJob, input);

/** Costs one print of the whole plate. Undefined until there is a material price and a sliced weight. */
export function estimateCost(usage: CostUsage, rates: CostRates, job: CostJob): CostEstimate | undefined {
  const hours = (usage.seconds ?? 0) / 3600;
  const resin = usage.resinMl !== undefined;
  const material = resin ? usage.resinMl! / 1000 * rates.resinPrice : (usage.grams ?? NaN) / rates.spoolGrams * rates.spoolPrice;
  if (!Number.isFinite(material) || !(resin ? rates.resinPrice : rates.spoolPrice) || !rates.currency) return undefined;
  const electricity = hours * rates.powerWatts / 1000 * rates.electricityPrice;
  const wear = hours * rates.wearPerHour;
  const lines: CostLine[] = [
    { key: "material", amount: material }, { key: "electricity", amount: electricity }, { key: "wear", amount: wear },
    { key: "work", amount: job.handsOnMinutes / 60 * rates.workPerHour },
    { key: "design", amount: job.designMinutes / 60 * rates.designPerHour / job.copies },
    { key: "other", amount: job.otherCost / job.copies },
    { key: "failure", amount: (material + electricity + wear) * rates.failurePercent / 100 },
  ];
  const each = lines.reduce((sum, line) => sum + line.amount, 0);
  const price = each * (1 + rates.profitPercent / 100);
  const missing = [
    ...(usage.seconds === undefined ? ["print time"] : [
      ...(rates.powerWatts && rates.electricityPrice ? [] : ["electricity"]), ...(rates.wearPerHour ? [] : ["printer wear"])]),
    ...(job.handsOnMinutes && rates.workPerHour ? [] : ["your hands-on work"]),
    ...(job.designMinutes && rates.designPerHour ? [] : ["design time"]),
  ];
  return { lines: lines.filter(line => line.amount > 0), each, all: each * job.copies, price, priceWithTax: price * (1 + rates.taxPercent / 100), missing };
}

const regionCurrencies: Record<string, string> = { IN: "INR", US: "USD", GB: "GBP", CA: "CAD", AU: "AUD", NZ: "NZD", JP: "JPY", CN: "CNY",
  SG: "SGD", AE: "AED", CH: "CHF", SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN", BR: "BRL", MX: "MXN", ZA: "ZAR", KR: "KRW", ID: "IDR",
  MY: "MYR", TH: "THB", PH: "PHP", VN: "VND", PK: "PKR", BD: "BDT", LK: "LKR", NP: "NPR", DE: "EUR", FR: "EUR", ES: "EUR", IT: "EUR",
  NL: "EUR", BE: "EUR", AT: "EUR", IE: "EUR", PT: "EUR", FI: "EUR", GR: "EUR" };
/** A starting guess from the system language. People can change it. */
export function currencyForLocale(locale: string) {
  try { return regionCurrencies[new Intl.Locale(locale).region ?? ""] ?? ""; } catch { return ""; }
}

/** Prices and design time that travel with the project. Every part is optional. */
export type ProjectCosting = { rates?: CostRates; job?: CostJob; designSeconds?: number };
export function readCosting(input: unknown): ProjectCosting | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  const { rates, job, designSeconds } = input as Record<string, unknown>;
  const result: ProjectCosting = { ...(rates ? { rates: readRates(rates) } : {}), ...(job ? { job: readJob(job) } : {}),
    ...(typeof designSeconds === "number" && Number.isFinite(designSeconds) && designSeconds > 0 ? { designSeconds: Math.min(Math.round(designSeconds), 1e8) } : {}) };
  return Object.keys(result).length ? result : undefined;
}
