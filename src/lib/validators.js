export const isMobile = (v) => /^[6-9]\d{9}$/.test(v);
export const isPan = (v) => /^[A-Z]{5}\d{4}[A-Z]$/.test(v);
export const isGstin = (v) => /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v);
export const isIfsc = (v) => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v);

export const mobileError = (v, required = true) => {
  if (!v) return required ? 'Mobile number is required' : null;
  return isMobile(v) ? null : 'Enter a valid 10-digit mobile number';
};

/** Keeps only digits, capped at `max` characters. */
export const digits = (v, max = 10) => String(v ?? '').replace(/\D/g, '').slice(0, max);
