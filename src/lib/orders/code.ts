import { randomInt } from "node:crypto";

// No 0/O/1/I/L to avoid confusion when read aloud or over the phone.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** "LN-7K3Q9" — ~28 million combinations; uniqueness is enforced by a DB constraint and retried. */
export function generateOrderCode(): string {
  let s = "";
  for (let i = 0; i < 5; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return `LN-${s}`;
}

export const ORDER_CODE_PATTERN = /^LN-[2-9A-HJKMNP-Z]{5}$/;
