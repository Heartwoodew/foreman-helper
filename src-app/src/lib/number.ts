/** Parse a field number. Accepts a decimal comma when there is no dot. */
export function parseLooseNumber(raw: string): number | null {
  const trimmed = raw.trim().replace(/\s/g, '');
  if (!trimmed) return null;
  const normalised = trimmed.includes('.') ? trimmed.replace(/,/g, '') : trimmed.replace(',', '.');
  if (!/^[-+]?\d*\.?\d+$/.test(normalised)) return null;
  const value = Number(normalised);
  return Number.isFinite(value) ? value : null;
}

export function formatNumber(value: number, maximumFractionDigits = 3): string {
  if (!Number.isFinite(value)) return '—';
  return value.toLocaleString('en-AU', {
    maximumFractionDigits,
    minimumFractionDigits: 0,
  });
}

export function formatFixed(value: number, digits: number): string {
  if (!Number.isFinite(value)) return '—';
  return value.toLocaleString('en-AU', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });
}

export type CalcOk<T> = { ok: true; value: T; warnings: string[] };
export type CalcResult<T> = CalcOk<T> | { ok: false; error: string };

export function ok<T>(value: T, warnings: string[] = []): CalcOk<T> {
  return { ok: true, value, warnings };
}

export function fail<T = never>(error: string): CalcResult<T> {
  return { ok: false, error };
}

export function requireFinite(value: number | null, label: string): string | null {
  if (value === null) return `Enter ${label}.`;
  if (!Number.isFinite(value)) return `${label} is not a number.`;
  return null;
}

export function requirePositive(value: number | null, label: string): string | null {
  const missing = requireFinite(value, label);
  if (missing) return missing;
  if ((value as number) <= 0) return `${label} must be greater than zero.`;
  return null;
}
