const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export const escapeHtml = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] || ch);
};

export const sanitizePhoneHref = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[^0-9+]/g, '');
};

/**
 * Neutralizes Excel/CSV formula injection for cells starting with =, +, -, @, tab, or CR.
 */
export const sanitizeExcelCell = (value: unknown): string | number => {
  if (typeof value === 'number') return value;
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/^[\s\t\r]*[=+\-@]|^[\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
};
