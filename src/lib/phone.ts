/** Ethiopian mobile numbers → E.164 (+2519XXXXXXXX / +2517XXXXXXXX). Returns null if invalid. */
export function normalizeEthiopianPhone(input: string): string | null {
  const digits = input.replace(/[^\d+]/g, "");
  const m =
    digits.match(/^\+251([79]\d{8})$/) ??
    digits.match(/^251([79]\d{8})$/) ??
    digits.match(/^0([79]\d{8})$/) ??
    digits.match(/^([79]\d{8})$/);
  return m ? `+251${m[1]}` : null;
}
