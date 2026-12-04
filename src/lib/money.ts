/** All money is stored and computed as integer santim (1 ETB = 100 santim). */

const formatter = new Intl.NumberFormat("en-ET", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** 125000 → "1,250 ETB" */
export function formatEtb(cents: number): string {
  return `${formatter.format(cents / 100)} ETB`;
}

/** "1,250.50" or 1250.5 → 125050. Rejects negatives and more than 2 decimals. */
export function parseEtbToCents(input: string | number): number {
  const raw = typeof input === "number" ? input.toString() : input.replace(/[,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) throw new Error(`Invalid ETB amount: ${input}`);
  const [whole, frac = ""] = raw.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

export function formatGrams(grams: number): string {
  return grams >= 1000 && grams % 1000 === 0 ? `${grams / 1000}kg` : `${grams}g`;
}
