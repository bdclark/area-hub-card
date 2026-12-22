/**
 * The tint multiplies this value by 100%, so accept only a plain number from
 * 0 through 1. Browser-time substitutions are resolved by the browser instead.
 */
export function validateBackgroundOpacity(value: string): string | undefined {
  if (/\b(?:var|env)\(/i.test(value)) return undefined;
  const text = value.trim();
  if (/^(?:\d+\.?\d*|\.\d+)$/.test(text)) {
    const number = Number(text);
    if (number >= 0 && number <= 1) return undefined;
  }
  return "value must be a plain number from 0 through 1";
}
